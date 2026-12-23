const density = 100;
let cWidth = 1200;
let cHeight = 600;
let cMargin = cWidth/5;
let INITIAL_SPEED_MAX = 28;
const MAX_SPEED = 70;
const INITIAL_MASS_MIN = 500;
const INITIAL_MASS_DELTA = 2000;
let DEATHSTAR_CRITICAL_MASS = 1000000;
let EXPLOSION_LIMIT = 100;
let EXPLOSION_SPEED = 500;
const EXPLOSION_FRAGMENTS = 1000;
let GRAVITY_CONSTANT = 3;
let SPAWN_RATE = 60;
const GRAVITY_SOFTENING = 50;
const FPS = 30;

let WORLD_LIMIT_MIN_X = -cMargin;
let WORLD_LIMIT_MAX_X = cWidth + cMargin;
let WORLD_LIMIT_MIN_Y = -cMargin;
let WORLD_LIMIT_MAX_Y = cHeight + cMargin;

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
        this.cooldown = 0;
        this.keepExplosionSpeed = false;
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
        ctx.strokeStyle = '#d0d0d0';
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
        ctx.strokeStyle = '#d0d0d0';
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
        this.simGeneration = 0;
        this.stepLock = Promise.resolve();
    }

    addBox(name, width, height, basePointX, basePointY){
        let newBox = new Box(name, width, height, basePointX, basePointY);
        this.shapes.push(newBox);
        return newBox;
    }
    addCircle(name, radius, centerX, centerY){
        let newCircle = new Circle(name, radius, centerX, centerY);
        if (!(renderMode === 'gpu' && gpuEngine.ready)) {
            this.shapes.push(newCircle);
        }
        if (renderMode === 'gpu' && gpuEngine.ready) {
            gpuEngine.queueSpawn({
                x: newCircle.basePoint.x,
                y: newCircle.basePoint.y,
                z: newCircle.basePoint.z || 0,
                radius: newCircle.radius,
                vx: newCircle.direction.dirX * newCircle.speed,
                vy: newCircle.direction.dirY * newCircle.speed,
                vz: newCircle.direction.dirZ * newCircle.speed,
                mass: newCircle.mass,
                kind: 0,
                id: newCircle.id
            });
        }
        return newCircle;
    }
    addLine(name, startPointX, startPointY, endPointX, endPointY){
        let newLine = new Line(name, startPointX, startPointY, endPointX, endPointY);
        this.lines.push(newLine);
        return newLine;
    }

    async removeBodyAt(x, y){
        const pickPadding = 4;
        if (renderMode === 'gpu' && gpuEngine.ready) {
            const removed = await gpuEngine.removeBodyAt(x, y, pickPadding);
            document.querySelector('#add-box').innerHTML = this.countShapes();
            return removed;
        }

        let hitIndex = -1;
        let hitDistance = Infinity;
        for (let i = 0; i < this.shapes.length; i++) {
            const shape = this.shapes[i];
            const dx = shape.basePoint.x - x;
            const dy = shape.basePoint.y - y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (distance <= (shape.radius || 0) + pickPadding && distance < hitDistance) {
                hitIndex = i;
                hitDistance = distance;
            }
        }
        if (hitIndex < 0) {
            return false;
        }

        this.shapes.splice(hitIndex, 1);
        this.clear();
        this.drawShapes();
        document.querySelector('#add-box').innerHTML = this.countShapes();
        return true;
    }

    drawShapes(){
        if (renderMode === 'gpu' && gpuEngine.ready) {
            gpuEngine.render();
            return;
        }
        for(let i = 0; i < this.shapes.length; i++){
            this.shapes[i].draw();
        }
        //this.shapes.forEach( shape => {  })
    }

    toGpuBodies(){
        return this.shapes.map(shape => ({
            x: shape.basePoint.x,
            y: shape.basePoint.y,
            z: shape.basePoint.z || 0,
            radius: shape.radius || 1,
            vx: shape.direction.dirX * shape.speed,
            vy: shape.direction.dirY * shape.speed,
            vz: shape.direction.dirZ * shape.speed,
            mass: shape.mass,
            alive: true,
            kind: shape.type === 'deathstar' ? 1 : 0,
            id: shape.id
        }));
    }

    applyGpuBodies(gpuBodies, count){
        for (let i = 0; i < count; i++) {
            const shape = this.shapes[i];
            const body = gpuBodies[i];
            if (!shape || !body) continue;

            shape.basePoint.x = body.x;
            shape.basePoint.y = body.y;
            shape.basePoint.z = body.z;
            shape.mass = body.mass;
            shape.radius = body.radius;

            const speed = Math.sqrt(body.vx*body.vx + body.vy*body.vy + body.vz*body.vz);
            shape.speed = speed;
            if (speed > 0) {
                shape.direction = {
                    dirX: body.vx / speed,
                    dirY: body.vy / speed,
                    dirZ: body.vz / speed
                };
            }
            if (!body.alive) {
                this.shapes[i] = null;
            }
        }
        this.shapes = this.shapes.filter(item => item != null);
    }

    countShapes(){
        if (renderMode === 'gpu' && gpuEngine.ready) {
            return gpuEngine.lastAliveCount;
        }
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

    step(t, graceDt){
        const run = this.stepLock.then(() => this.stepNow(t, graceDt), () => this.stepNow(t, graceDt));
        this.stepLock = run.catch(() => {});
        return run;
    }

    async stepNow(t, graceDt){
        if (t == null) t = 1 / FPS;
        if (graceDt == null) graceDt = t;
        const generation = this.simGeneration;

        if (renderMode === 'gpu' && gpuEngine.ready) {
            await gpuEngine.step({
                dt: t,
                graceDt: graceDt,
                gravity: GRAVITY_CONSTANT,
                softening: GRAVITY_SOFTENING,
                maxSpeed: currentMaxSpeed(),
                minX: WORLD_LIMIT_MIN_X,
                maxX: WORLD_LIMIT_MAX_X,
                minY: WORLD_LIMIT_MIN_Y,
                maxY: WORLD_LIMIT_MAX_Y,
                density: density,
                deathstarMass: DEATHSTAR_CRITICAL_MASS,
                explosionMass: DEATHSTAR_CRITICAL_MASS * EXPLOSION_LIMIT,
                explosionSpeed: EXPLOSION_SPEED,
                explosionFragments: EXPLOSION_FRAGMENTS,
                nextId: () => {
                    shapeIdSequence++;
                    return shapeIdSequence;
                }
            });
            if (generation !== this.simGeneration) return;
        } else {
            this.clear();
            this.gravitate();
            this.move(t, graceDt);
            this.purge();
            this.checkCollisions();
            this.explodeUnstableBodies();
            this.drawShapes();
        }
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
                if (r < 1e-6) continue;
                let softenedR2 = r*r + GRAVITY_SOFTENING*GRAVITY_SOFTENING;
                let interaction = Math.min(
                    gravityFactor(this.shapes[i].cooldown),
                    gravityFactor(this.shapes[j].cooldown)
                );
                let fMod = (GRAVITY_CONSTANT*m1*m2)/softenedR2 * interaction;
                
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

    move(t, graceDt){
        if (graceDt == null) graceDt = t;
        this.shapes = this.shapes.map( (s,index) => {
            let acceleration = {
                x: s.resultant.x/s.mass,
                y: s.resultant.y/s.mass,
                z: s.resultant.z/s.mass
            }
            //if (index== 1){ console.log(`A: ${JSON.stringify(acceleration)}`) }

            let vx = s.speed * s.direction.dirX + acceleration.x * t;
            let vy = s.speed * s.direction.dirY + acceleration.y * t;
            let vz = s.speed * s.direction.dirZ + acceleration.z * t;

            s.basePoint.x += vx * t;
            s.basePoint.y += vy * t;
            s.basePoint.z += vz * t;
            const previousCooldown = s.cooldown || 0;
            s.cooldown = Math.max(previousCooldown - graceDt, 0);

            let speed = Math.sqrt(vx*vx + vy*vy + vz*vz);
            let maxSpeed = currentMaxSpeed();
            if (!s.keepExplosionSpeed && previousCooldown <= 0 && speed > maxSpeed) {
                let scale = maxSpeed / speed;
                vx *= scale;
                vy *= scale;
                vz *= scale;
                speed = maxSpeed;
            }
            s.speed = speed;
            if (speed > 0) {
                s.direction = {
                    dirX: vx/speed,
                    dirY: vy/speed,
                    dirZ: vz/speed
                };
            }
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
        if (renderMode === 'gpu' && gpuEngine.ready) {
            gpuEngine.clear();
            return;
        }
        if (ctx) ctx.clearRect(0, 0, this.width, this.height);
    }
    reset(){
        this.simGeneration++;
        this.shapes = [];
        if (renderMode === 'gpu' && gpuEngine.ready) {
            gpuEngine.clear();
        } else {
            this.clear();
        }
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
        let maxSpeed = currentMaxSpeed();
        const mergedCooldown = Math.max(e1.cooldown || 0, e2.cooldown || 0);
        const keepExplosionSpeed = Boolean(e1.keepExplosionSpeed || e2.keepExplosionSpeed);
        if (!keepExplosionSpeed && mergedCooldown <= 0 && speed > maxSpeed) {
            let scale = maxSpeed / speed;
            vX *= scale;
            vY *= scale;
            vZ *= scale;
            speed = maxSpeed;
        }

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
        newCircle.cooldown = mergedCooldown;
        newCircle.keepExplosionSpeed = keepExplosionSpeed;

        if (newMass >= DEATHSTAR_CRITICAL_MASS) {
            newCircle = new DeathStar(newCircle);
            newCircle.radius = radius;
            newCircle.direction = dir;
            newCircle.speed = speed;
            newCircle.mass = newMass;
            newCircle.cooldown = mergedCooldown;
            newCircle.keepExplosionSpeed = keepExplosionSpeed;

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
                if ((e1.cooldown || 0) > 0 && (e2.cooldown || 0) > 0) {
                    continue;
                }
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

    explodeUnstableBodies(){
        const explosionMass = DEATHSTAR_CRITICAL_MASS * EXPLOSION_LIMIT;
        const survivors = [];

        for (const shape of this.shapes) {
            if (!shape || shape.mass < explosionMass) {
                if (shape) survivors.push(shape);
                continue;
            }

            const pieceMass = shape.mass / EXPLOSION_FRAGMENTS;
            const radius = Math.pow((3 * pieceMass) / (4 * Math.PI * density), 1 / 3);
            const neighborAngle = (2 * Math.PI) / EXPLOSION_FRAGMENTS;
            const cooldown = 3;
            const baseVx = shape.direction.dirX * shape.speed;
            const baseVy = shape.direction.dirY * shape.speed;
            const comX = shape.basePoint.x;
            const comY = shape.basePoint.y;
            const spawnRadius = Math.max(shape.radius, radius);

            for (let i = 0; i < EXPLOSION_FRAGMENTS; i++) {
                const angle = neighborAngle * i;
                const dirX = Math.cos(angle);
                const dirY = Math.sin(angle);
                const vx = baseVx + dirX * EXPLOSION_SPEED;
                const vy = baseVy + dirY * EXPLOSION_SPEED;
                const speed = Math.sqrt(vx * vx + vy * vy);
                let fragment = new Circle('fragment', radius, comX + dirX * spawnRadius, comY + dirY * spawnRadius, shape.basePoint.z);
                fragment.mass = pieceMass;
                fragment.radius = radius;
                fragment.speed = speed;
                fragment.cooldown = cooldown;
                fragment.keepExplosionSpeed = true;
                fragment.direction = speed > 0 ? { dirX: vx / speed, dirY: vy / speed, dirZ: 0 } : { dirX: 0, dirY: 0, dirZ: 0 };
                if (pieceMass >= DEATHSTAR_CRITICAL_MASS) {
                    fragment = new DeathStar(fragment);
                    fragment.mass = pieceMass;
                    fragment.radius = radius;
                    fragment.speed = speed;
                    fragment.cooldown = cooldown;
                    fragment.keepExplosionSpeed = true;
                    fragment.direction = speed > 0 ? { dirX: vx / speed, dirY: vy / speed, dirZ: 0 } : { dirX: 0, dirY: 0, dirZ: 0 };
                }
                survivors.push(fragment);
            }
        }

        this.shapes = survivors;
    }

    getDistance(e1,e2){
        let deltax = e2.basePoint.x - e1.basePoint.x;
        let deltay = e2.basePoint.y - e1.basePoint.y;
        let deltaz = e2.basePoint.z - e1.basePoint.z;
        // return Math.sqrt(Math.pow(deltax,2) + Math.pow(deltay,2) + Math.pow(deltaz,2));
        return Math.sqrt(deltax*deltax + deltay*deltay + deltaz*deltaz);
    }

    getDirection(e1,e2,r=null){
        if (r == null) r = this.getDistance(e1,e2);
        if (r < 1e-6) return new Vector(0, 0, 0);
        let dirX = (e2.basePoint.x - e1.basePoint.x)/r;
        let dirY = (e2.basePoint.y - e1.basePoint.y)/r;
        let dirZ = (e2.basePoint.z - e1.basePoint.z)/r;
        return new Vector(dirX, dirY, dirZ);
    }

    async getHeaviest(){
        if (renderMode === 'gpu' && gpuEngine.ready) {
            const bodies = await gpuEngine.readBodies();
            if (!bodies.length) return null;
            let heaviest = bodies[0];
            for (let body of bodies){
                if (body.mass > heaviest.mass) heaviest = body;
            }
            return heaviest;
        }
        let heaviest = this.shapes[0];
        for (let shape of this.shapes){
            if (shape.mass > heaviest.mass) heaviest = shape;
        }
        return heaviest;
    }
}

let canva = new Canva('testCanva', cWidth, cHeight);

const c = document.getElementById("myCanvas");
let ctx = null;
let renderMode = 'cpu';
const gpuEngine = new GpuEngine();
resizeCanvas();
let graphicsReady = initGraphics().then(() => {
    resizeCanvas();
});
window.addEventListener('resize', resizeCanvas);
if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => resizeCanvas()).observe(c.parentElement);
}

function updateWorldLimits(){
    cMargin = cWidth/5;
    WORLD_LIMIT_MIN_X = -cMargin;
    WORLD_LIMIT_MAX_X = cWidth + cMargin;
    WORLD_LIMIT_MIN_Y = -cMargin;
    WORLD_LIMIT_MAX_Y = cHeight + cMargin;
}

function resizeCanvas(){
    const wrap = c.parentElement;
    const width = Math.max(1, Math.floor(wrap.clientWidth));
    const height = Math.max(1, Math.floor(wrap.clientHeight));
    if (c.width === width && c.height === height) {
        return;
    }

    c.width = width;
    c.height = height;
    cWidth = width;
    cHeight = height;
    canva.width = width;
    canva.height = height;
    updateWorldLimits();

    if (renderMode === 'gpu' && gpuEngine.ready) {
        gpuEngine.resize();
    } else if (renderMode === 'cpu') {
        canva.clear();
        canva.drawShapes();
    }
}

function setComputeIndicator(mode){
    const indicator = document.querySelector('#compute-indicator');
    if (!indicator) return;
    indicator.className = 'compute-indicator ' + mode;
    indicator.textContent = mode === 'gpu' ? 'GPU' : mode === 'cpu' ? 'CPU' : '...';
}

async function initGraphics(){
    setComputeIndicator('pending');
    try {
        await gpuEngine.init(c);
        renderMode = 'gpu';
        setComputeIndicator('gpu');
        canva.clear();
    } catch (error) {
        console.warn('WebGPU fallback para CPU:', error);
        ctx = c.getContext('2d');
        renderMode = 'cpu';
        setComputeIndicator('cpu');
    }
}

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
c.addEventListener('contextmenu',(e)=>{
    e.preventDefault();
})

c.addEventListener('mousedown',(e)=>{
    if (e.button === 2) {
        e.preventDefault();
        const point = canvasPoint(e);
        canva.removeBodyAt(point.x, point.y);
        return;
    }
    if (e.button !== 0) return;
    mouseIsHolding = true;
    addOneCircle(e);
})

c.addEventListener('mouseup',(e)=>{
    if (e.button !== 0) return;
    mouseIsHolding = false;
    lastAddedTime = 0;
})

function canvasPoint(e){
    const rect = c.getBoundingClientRect();
    return {
        x: (e.clientX - rect.left) * (c.width / rect.width),
        y: (e.clientY - rect.top) * (c.height / rect.height)
    };
}

let mouseX, mouseY
c.addEventListener('mousemove',(e)=>{
    mouseX = e.clientX;
    mouseY = e.clientY;
})

function addOneCircle(){
    let addDelay = 0;
    let cRect = c.getBoundingClientRect()
    canva.addCircle('aaa', 10, mouseX - cRect.x, mouseY - cRect.y)
    canva.drawShapes();
    document.querySelector('#add-box').innerHTML = canva.countShapes();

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
            canva.drawShapes();
            document.querySelector('#add-box').innerHTML = canva.countShapes();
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
let isStepping = false;
let lastFrameTime = 0;
async function play(playbackSpeed = 0.5){
    await graphicsReady;
    if (!isPlaying) return;
    document.querySelector('#animation-play').innerHTML = 'STOP';
    lastFrameTime = performance.now();

    const tick = (now) => {
        if (!isPlaying) return;
        const frameDt = Math.min((now - lastFrameTime) / 1000, 1 / FPS);
        const deltaT = frameDt * playbackSpeed;
        lastFrameTime = now;
        if (!isStepping) {
            isStepping = true;
            Promise.resolve(canva.step(deltaT, frameDt)).finally(() => {
                isStepping = false;
            });
        }
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

function stop(){
    document.querySelector('#animation-play').innerHTML = 'PLAY';
    isPlaying = false;
}

function togglePlay(){
    if (isPlaying) {
        stop();
    } else {
        isPlaying = true;
        play();
    }
}

function reset(){
    isPlaying ? togglePlay() : false;
    isAutoSpawning ? toggleAutoSpawn() : false;
    document.querySelector('#add-box').innerHTML = 'ADD'
    canva.reset();
}

function oneStep(){
    canva.step(1 / FPS);
}

function normalize([x, y, z]){
    let mod = Math.sqrt(Math.pow(x,2) + Math.pow(y,2) + Math.pow(z,2))
    return [ x/mod, y/mod, z/mod ]
}

async function heaviest(){
    console.log('HEAVIEST:');
    console.log(await canva.getHeaviest());
}

function gravityFactor(cooldown){
    const remaining = cooldown || 0;
    if (remaining <= 0) {
        return 1;
    }
    return Math.max(0, Math.min(1, 1 - remaining / 3));
}

function currentMaxSpeed(){
    return Math.max(MAX_SPEED, INITIAL_SPEED_MAX);
}

function bindSimulationSliders(){
    let gravitySlider = document.querySelector('#gravity-slider');
    let speedSlider = document.querySelector('#speed-slider');
    let spawnRateSlider = document.querySelector('#spawn-rate-slider');
    let criticalMassSlider = document.querySelector('#critical-mass-slider');
    let explosionLimitSlider = document.querySelector('#explosion-limit-slider');
    let explosionSpeedSlider = document.querySelector('#explosion-speed-slider');
    let gravityValue = document.querySelector('#gravity-value');
    let speedValue = document.querySelector('#speed-value');
    let spawnRateValue = document.querySelector('#spawn-rate-value');
    let criticalMassValue = document.querySelector('#critical-mass-value');
    let explosionLimitValue = document.querySelector('#explosion-limit-value');
    let explosionSpeedValue = document.querySelector('#explosion-speed-value');

    gravitySlider.addEventListener('input', () => {
        GRAVITY_CONSTANT = Number(gravitySlider.value);
        gravityValue.textContent = GRAVITY_CONSTANT;
    });

    speedSlider.addEventListener('input', () => {
        INITIAL_SPEED_MAX = Number(speedSlider.value);
        speedValue.textContent = INITIAL_SPEED_MAX;
    });

    spawnRateSlider.addEventListener('input', () => {
        SPAWN_RATE = Math.max(0, Math.min(5000, Number(spawnRateSlider.value)));
        spawnRateValue.textContent = SPAWN_RATE;
        if (isAutoSpawning) {
            autoSpawn();
        }
    });

    criticalMassSlider.addEventListener('input', () => {
        DEATHSTAR_CRITICAL_MASS = Number(criticalMassSlider.value);
        criticalMassValue.textContent = DEATHSTAR_CRITICAL_MASS;
    });

    explosionLimitSlider.addEventListener('input', () => {
        EXPLOSION_LIMIT = Math.max(1, Math.min(100, Number(explosionLimitSlider.value)));
        explosionLimitValue.textContent = EXPLOSION_LIMIT;
    });

    explosionSpeedSlider.addEventListener('input', () => {
        EXPLOSION_SPEED = Number(explosionSpeedSlider.value);
        explosionSpeedValue.textContent = EXPLOSION_SPEED;
    });
}

bindSimulationSliders();

let isAutoSpawning = false;
let autoSpawnFrame = null;
let autoSpawnLastTime = 0;
let autoSpawnCarry = 0;

function stopAutoSpawnLoop(){
    if (autoSpawnFrame != null) {
        cancelAnimationFrame(autoSpawnFrame);
        autoSpawnFrame = null;
    }
}

function toggleAutoSpawn(){
    if (isAutoSpawning){
        isAutoSpawning = false;
        stopAutoSpawnLoop();
        document.querySelector('#animation-spawn').style.backgroundColor = 'rgb(180,180,180)';
    } else {
        isAutoSpawning = true;
        autoSpawn();
        document.querySelector('#animation-spawn').style.backgroundColor = 'green';
    }
}

function autoSpawn(){
    stopAutoSpawnLoop();
    if (!isAutoSpawning || SPAWN_RATE <= 0) {
        return;
    }

    autoSpawnLastTime = performance.now();
    autoSpawnCarry = 0;

    const tick = (now) => {
        if (!isAutoSpawning || SPAWN_RATE <= 0) {
            autoSpawnFrame = null;
            return;
        }

        const deltaSeconds = Math.min((now - autoSpawnLastTime) / 1000, 0.1);
        autoSpawnLastTime = now;
        autoSpawnCarry += deltaSeconds * SPAWN_RATE;

        let spawned = 0;
        while (autoSpawnCarry >= 1) {
            autoSpawnCarry -= 1;
            canva.addCircle('aaa', 5, Math.floor(cWidth*Math.random()), Math.floor(cHeight*Math.random()));
            spawned++;
        }

        if (spawned) {
            canva.drawShapes();
            document.querySelector('#add-box').innerHTML = canva.countShapes();
        }

        autoSpawnFrame = requestAnimationFrame(tick);
    };

    autoSpawnFrame = requestAnimationFrame(tick);
}