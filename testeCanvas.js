const density = 100;
const cWidth = 1200;
const cHeight = 600;
const cMargin = cWidth/5;
const INITIAL_SPEED_MAX = 100;
const INITIAL_MASS_MIN = 500;
const INITIAL_MASS_DELTA = 2000;
const DEATHSTAR_CRITICAL_MASS = 1000000;
const GRAVITY_CONSTANT = 1000;
const FPS = 30;

const WORLD_LIMIT_MIN_X = -cMargin;
const WORLD_LIMIT_MAX_X = cWidth + cMargin;
const WORLD_LIMIT_MIN_Y = -cMargin;
const WORLD_LIMIT_MAX_Y = cHeight + cMargin;

let shapeIdSequence = 0;

class Point {
    constructor(x,y,z=0){
        this.x = x;
        this.y = y;
        this.z = z;
    }
}

class Vector {
    constructor(x,y,z=0){
        this.x = x;
        this.y = y;
        this.z = z;
    }
    normalize(){

    }
}

class Connector {
    constructor(startPoint,endPoint){
        this.startPoint = startPoint;
        this.endPoint = endPoint;
    }
    draw(){
        const pm = new Point(this.startPoint.x + (this.endPoint.x - this.startPoint.x)/2, this.startPoint.x + (this.endPoint.y - this.startPoint.y)/2)
        ctx.beginPath();
        ctx.moveTo(this.startPoint.x,this.startPoint.y);
        ctx.bezierCurveTo(pm.x, this.startPoint.y, pm.x, this.endPoint.y, this.endPoint.x, this.endPoint.y);
        ctx.stroke();
    }
}

class Shape {
    constructor(name, type, basePoint){
        this.name = name;
        this.type = type;
        this.basePoint = basePoint;
        this.speed = INITIAL_SPEED_MAX * Math.random();
        this.id = shapeIdSequence + 1;
        shapeIdSequence++;

        let [dirX, dirY, dirZ] = normalize([ -1 + 2 * Math.random(), -1 + 2 * Math.random(), 0 ]);
        this.direction = { dirX, dirY, dirZ };
        this.resultant = { x: 0, y: 0, z: 0 };
        this.mass = INITIAL_MASS_MIN + INITIAL_MASS_DELTA * Math.random();
    }

}

class Line extends Shape {
    constructor(name, startPointX, startPointY, endPointX, endPointY ){
        super(name, 'line', new Point(startPointX, startPointY));

        this.startPoint = new Point(startPointX, startPointY);
        this.endPoint = new Point(endPointX, endPointY);
        this.middlePoint = new Point((endPointX-startPointX)/2, (endPointY-startPointY)/2);
    }
    draw(){
        ctx.beginPath();
        ctx.moveTo(this.startPoint.x, this.startPoint.y);
        ctx.lineTo(this.endPoint.x, this.endPoint.y);
        ctx.stroke();
    }
}

class Box extends Shape {
    constructor(name, width, height, baseX = 0, baseY = 0) {
        super(name,'box', new Point(baseX,baseY))

        this.width = width;
        this.height = height;
        this.leftAnchor = new Point(this.basePoint.x, this.basePoint.y + this.height/2);
        this.rightAnchor = new Point(this.basePoint.x + width, this.basePoint.y + this.height/2);
        this.topAnchor = new Point(this.basePoint.x + this.width/2, this.basePoint.y);
        this.bottomAnchor = new Point(this.basePoint.x + this.width/2, this.basePoint.y + this.height);
    }
    draw(){
        ctx.beginPath();
        ctx.rect(this.basePoint.x, this.basePoint.y, this.width, this.height);
        ctx.stroke();
    }
}

class Circle extends Shape {
    constructor(name, radius, centerX = 0, centerY = 0, centerZ = 0){
        super(name,"circle",new Point(centerX,centerY,centerZ));

        //this.radius = radius;
        this.radius = Math.pow( (3 * this.mass)/(4 * Math.PI * density) ,(1/3));

        // this.leftAnchor = new Point(this.basePoint.x - this.radius, this.basePoint.y);
        // this.rightAnchor = new Point(this.basePoint.x + this.radius, this.basePoint.y);
        // this.topAnchor = new Point(this.basePoint.x, this.basePoint.y + this.radius);
        // this.bottomAnchor = new Point(this.basePoint.x, this.basePoint.y - this.radius);
    }
    draw(){
        ctx.beginPath();
        ctx.arc(this.basePoint.x, this.basePoint.y, this.radius, 0, 2*Math.PI);
        ctx.stroke();
    }
}

class DeathStar extends Circle {
    constructor(el){
        super(el.name, el.radius, el.basePoint.x, el.basePoint.y, el.basePoint.z)
        this.type = 'deathstar';
    }
    draw(){
        ctx.beginPath();
        ctx.strokeStyle = 'red';
        ctx.arc(this.basePoint.x, this.basePoint.y, this.radius, 0, 2*Math.PI);
        ctx.stroke();
        ctx.strokeStyle = 'black';
    }
    findEnemies(){
    
    }
}

class Canva {
    constructor(name, width, height){
        this.name = name;
        this.shapes = [];
        this.lines = [];
        this.connectors = [];
        this.width = width;
        this.height = height;
    }

    addBox(name, width, height, basePointX, basePointY){
        let newBox = new Box(name, width, height, basePointX, basePointY);
        this.shapes.push(newBox);
        return newBox;
    }
    addCircle(name, radius, centerX, centerY){
        let newCircle = new Circle(name, radius, centerX, centerY);
        this.shapes.push(newCircle);
        return newCircle;
    }
    addLine(name, startPointX, startPointY, endPointX, endPointY){
        let newLine = new Line(name, startPointX, startPointY, endPointX, endPointY);
        this.lines.push(newLine);
        return newLine;
    }

    drawShapes(){
        for(let i = 0; i < this.shapes.length; i++){
            this.shapes[i].draw();
        }
        //this.shapes.forEach( shape => {  })
    }

    countShapes(){
        return this.shapes.length;
    }

    addConnector(originAnchor, destinationAnchor){
        let newConnector = new Connector(originAnchor, destinationAnchor);
        this.connectors.push(newConnector);
        return newConnector;
    }

    drawConnectors(){
        this.connectors.forEach( connector => { connector.draw(); })
    }

    countConnectors(){
        return this.connectors.length;
    }

    step(t){
        this.clear();
        this.gravitate();
        this.move(t);
        this.purge();
        this.checkCollisions();
        this.drawShapes();
        document.querySelector('#add-box').innerHTML = this.countShapes();
    }

    gravitate(){
        for(let i=0; i<this.shapes.length; i++){
            this.shapes[i].resultant.x = 0;
            this.shapes[i].resultant.y = 0;
            this.shapes[i].resultant.z = 0;
        }

        for(let i=0; i<this.shapes.length; i++){
            for (let j=i+1; j<this.shapes.length; j++){
                let m1 = this.shapes[i].mass;
                let m2 = this.shapes[j].mass;
                let r = this.getDistance(this.shapes[i],this.shapes[j]);
                let fMod = (GRAVITY_CONSTANT*m1*m2)/Math.pow(r,2);
                
                let dir = this.getDirection(this.shapes[i], this.shapes[j], r)

                this.shapes[i].resultant.x += fMod * dir.x;
                this.shapes[i].resultant.y += fMod * dir.y;
                this.shapes[i].resultant.z += fMod * dir.z;
                
                this.shapes[j].resultant.x += -fMod * dir.x;
                this.shapes[j].resultant.y += -fMod * dir.y;
                this.shapes[j].resultant.z += -fMod * dir.z;
            }
        }
    }

    move(t){
        this.shapes = this.shapes.map( (s,index) => {
            let acceleration = {
                x: s.resultant.x/s.mass,
                y: s.resultant.y/s.mass,
                z: s.resultant.z/s.mass
            }
            //if (index== 1){ console.log(`A: ${JSON.stringify(acceleration)}`) }

            s.basePoint.x = s.basePoint.x + s.speed*s.direction.dirX*t + 0,5*(acceleration.x * Math.pow(t,2));
            s.basePoint.y = s.basePoint.y + s.speed*s.direction.dirY*t + 0,5*(acceleration.y * Math.pow(t,2));
            s.basePoint.z = s.basePoint.z + s.speed*s.direction.dirZ*t + 0,5*(acceleration.z * Math.pow(t,2));
            return s;
        })
    }
    purge(){
        for(let i=0; i<this.shapes.length; i++ ){
            let shape = this.shapes[i];
            if( shape.basePoint.x < WORLD_LIMIT_MIN_X ||
                shape.basePoint.x > WORLD_LIMIT_MAX_X || 
                shape.basePoint.y < WORLD_LIMIT_MIN_Y ||
                shape.basePoint.y > WORLD_LIMIT_MAX_Y ){

                this.shapes[i] = null;
                //console.log(`PURGE: ${shape.id}`);
            }
        }
        this.shapes = this.shapes.filter( item => { return item == null ? false : true } );
    }
    clear(){
        ctx.clearRect(0, 0, this.width, this.height);
    }
    reset(){
        this.shapes = [];
        this.clear();
        isAutoSpawning = false;
        console.log(`Shapes: ${this.countShapes()}`)

    }

    merge(e1, e2){
        // mv = m1v1 + m2v2
        let m1 = e1.mass;
        let m2 = e2.mass;
        let newMass = m1 + m2;

        let v1x = e1.direction.dirX * e1.speed;
        let v1y = e1.direction.dirY * e1.speed;
        let v1z = e1.direction.dirZ * e1.speed;

        let v2x = e2.direction.dirX * e2.speed;
        let v2y = e2.direction.dirY * e2.speed;
        let v2z = e2.direction.dirZ * e2.speed;

        let vX = ( v1x*m1 + v2x*m2) / (newMass);
        let vY = ( v1y*m1 + v2y*m2) / (newMass);
        let vZ = ( v1z*m1 + v2z*m2) / (newMass);

        let speed = Math.sqrt( Math.pow(vX,2) + Math.pow(vY,2) + Math.pow(vZ,2) );

        let dir = {
            dirX: vX/speed,
            dirY: vY/speed,
            dirZ: vZ/speed
        };

        // m = vol * density => vol = m / density
        // vol = (4 pi r3)/3 => r = ( 3m/(4 pi density) )^(1/3)
        let radius = Math.pow( (3 * newMass)/(4 * Math.PI * density) ,(1/3));

        let position = {
            x: (e1.basePoint.x*m1 + e2.basePoint.x*m2)/newMass,
            y: (e1.basePoint.y*m1 + e2.basePoint.y*m2)/newMass,
            z: (e1.basePoint.z*m1 + e2.basePoint.z*m2)/newMass
        };

        let newCircle = new Circle('nnn', 1, position.x, position.y, position.z);
        newCircle.radius = radius;
        newCircle.direction = dir;
        newCircle.speed = speed;
        newCircle.mass = newMass;

        if (newMass >= DEATHSTAR_CRITICAL_MASS) {
            newCircle = new DeathStar(newCircle);
            newCircle.radius = radius;
            newCircle.direction = dir;
            newCircle.speed = speed;
            newCircle.mass = newMass;

            if(e1.type != 'deathstar' && e2.type != 'deathstar'){
                console.log('New Deathstar is born!')
                console.log(newCircle)
            }
        }

        return newCircle;
    }

    checkCollisions(){
        let collisions = this.shapes.map( (e1,index) => {
            let toMerge = [];
            for (let i = index + 1; i < this.shapes.length; i++) {
                let e2 = this.shapes[i];
                let d = Math.abs(this.getDistance( e1, e2 ));
                if ( d < (e1.radius + e2.radius) ){ toMerge.push(i) }
            }
            return toMerge;
        });

        ///////////////////////

        for(let i = collisions.length-1; i>=0; i--){
            let mergeItens = collisions[i];
            
            if (mergeItens.length>0){
                for(let j = 0; j < mergeItens.length; j++){
                    //console.log(`merging ${mergeItens[j]}->${i}`);

                    if(this.shapes[i] && this.shapes[mergeItens[j]]){
                        this.shapes[i] = this.merge(this.shapes[i],this.shapes[mergeItens[j]]);
                        this.shapes[mergeItens[j]] = null;

                        //update references
                        collisions = collisions.map(col=>{
                            return col.map(cc=>{
                                return cc == mergeItens[j] ? i : cc;
                            });
                        })
                    }
                }
            }
        }

        this.shapes = this.shapes.filter( f => { if(f) return true})
    }

    getDistance(e1,e2){
        let deltax = e2.basePoint.x - e1.basePoint.x;
        let deltay = e2.basePoint.y - e1.basePoint.y;
        let deltaz = e2.basePoint.z - e1.basePoint.z;
        // return Math.sqrt(Math.pow(deltax,2) + Math.pow(deltay,2) + Math.pow(deltaz,2));
        return Math.sqrt(deltax*deltax + deltay*deltay + deltaz*deltaz);
    }

    getDirection(e1,e2,r=null){
        if (!r) r = this.getDistance(e1,e2);
        let dirX = (e2.basePoint.x - e1.basePoint.x)/r;
        let dirY = (e2.basePoint.y - e1.basePoint.y)/r;
        let dirZ = (e2.basePoint.z - e1.basePoint.z)/r;
        return new Vector(dirX, dirY, dirZ);
    }

    getHeaviest(){
        let heaviest = this.shapes[0];
        for (let shape of this.shapes){
            if (shape.mass > heaviest.mass) heaviest = shape;
        }
        return heaviest;
    }
}

let canva = new Canva('testCanva', cWidth, cHeight);

const c = document.getElementById("myCanvas");
const ctx = c.getContext("2d");

// let b1 = canva.addBox('box1', 150, 100, 20, 100);
// let c1 = canva.addCircle('circle1', 50, 20+75, 100+50);
// let b2 = canva.addBox('box2', 150, 100, 300, 250);
// let b3 = canva.addBox('box3', 150, 100, 20, 400);
// let b4 = canva.addBox('box4', 150, 100, 600, 250);

// let l1 = canva.addLine('line1', 10, 10, 500, 200);

// canva.addConnector(c1.rightAnchor, b2.leftAnchor);
// canva.addConnector(b3.rightAnchor, b2.leftAnchor);
// canva.addConnector(b2.rightAnchor, b4.leftAnchor);

// canva.drawShapes();
// canva.drawConnectors();


let mouseIsHolding = false;
c.addEventListener('mousedown',(e)=>{
    mouseIsHolding = true;
    addOneCircle(e);
})

c.addEventListener('mouseup',(e)=>{
    mouseIsHolding = false;
    lastAddedTime = 0;
})

let mouseX, mouseY
c.addEventListener('mousemove',(e)=>{
    mouseX = e.clientX;
    mouseY = e.clientY;
})

function addOneCircle(){
    let addDelay = 0;
    let cRect = c.getBoundingClientRect()
    canva.addCircle('aaa', 10, mouseX - cRect.x, mouseY - cRect.y)
    //console.log();
    //canva.drawShapes();

    if (mouseIsHolding) {
        let timer = setTimeout(()=>{
            clearTimeout(timer);
            addOneCircle();
        },addDelay);
    }

}

function addBoxes(quantity = 100){
    let t = 5;

    for (let index = 0; index < quantity; index++) {
        let timer = setTimeout(()=>{
            // ctx.clearRect(0,0,c.width,c.height);
            //canva.shapes = []
            canva.addBox('aaa',150,100, Math.floor(650*Math.random()), Math.floor(500*Math.random()) );
            canva.drawShapes();
            document.querySelector('#add-box').innerHTML = `${index+1}/${canva.countShapes()}`;
            clearTimeout(timer);
        },t+t*index);
    }
}

function addCircles(quantity = 1000){
    let t = 1;

    for (let index = 0; index < quantity; index++) {
        let timer = setTimeout(()=>{
            canva.addCircle('aaa', 5, Math.floor(cWidth*Math.random()), Math.floor(cHeight*Math.random()) );
            //canva.drawShapes();
            //document.querySelector('#add-box').innerHTML = `${index+1}/${canva.countShapes()}`;
            clearTimeout(timer);
        },t*index);
    }
}

// function animation(){
//     let duration = 10000;
//     let fps = 30;
//     let deltaT = 1/fps;
//     let steps = (duration/1000) * fps

//     for (let i = 0; i <= steps; i++) {
//         let a = setTimeout(()=>{
//             canva.step(deltaT);
//             console.log(i," ", i*deltaT);
//             clearTimeout(a);
//         },1000*i*deltaT)
//     }
// }

let isPlaying = false;
function play(playbackSpeed = 1){
    document.querySelector('#animation-play').innerHTML = 'STOP';
    isPlaying = true;
    let deltaT = 1/FPS;

    let timer = setTimeout(()=>{
        canva.step(deltaT*playbackSpeed);
        clearTimeout(timer);
        if (isPlaying) play();
    }, 1000 * deltaT)
}

function stop(){
    document.querySelector('#animation-play').innerHTML = 'PLAY';
    isPlaying = false;
}

function togglePlay(){
    isPlaying ? stop() : play() ;
}

function reset(){
    isPlaying ? togglePlay() : false;
    isAutoSpawning ? toggleAutoSpawn() : false;
    document.querySelector('#add-box').innerHTML = 'ADD'
    canva.reset();
}

function oneStep(){
    canva.step();
}

function normalize([x, y, z]){
    let mod = Math.sqrt(Math.pow(x,2) + Math.pow(y,2) + Math.pow(z,2))
    return [ x/mod, y/mod, z/mod ]
}

function heaviest(){
    console.log('HEAVIEST:');
    console.log(canva.getHeaviest());
}

let isAutoSpawning = false;
function toggleAutoSpawn(){
    if (isAutoSpawning){
        isAutoSpawning = false;
        document.querySelector('#animation-spawn').style.backgroundColor = 'rgb(180,180,180)';
    } else {
        isAutoSpawning = true;
        autoSpawn();
        document.querySelector('#animation-spawn').style.backgroundColor = 'green';
    }
}

function autoSpawn(){
    let t = 1
    let timer = setInterval( () => {
        canva.addCircle('aaa', 5, Math.floor(cWidth*Math.random()), Math.floor(cHeight*Math.random()) );
        clearTimeout(timer);
        if(isAutoSpawning) autoSpawn()
    }, t);
}