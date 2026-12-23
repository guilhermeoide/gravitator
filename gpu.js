const BODY_FLOATS = 12;
const BODY_BYTES = BODY_FLOATS * 4;
const WORKGROUP_SIZE = 64;
const UNIFORM_BYTES = 64;

const BODY_STRUCT = `
struct Body {
    pos: vec4f,
    vel: vec4f,
    info: vec4u,
};

struct Params {
    count: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
    dt: f32,
    gravity: f32,
    softening: f32,
    maxSpeed: f32,
    minX: f32,
    maxX: f32,
    minY: f32,
    maxY: f32,
    density: f32,
    deathstarMass: f32,
    graceDt: f32,
    _pad4: f32,
};
`;

const INTEGRATE_SHADER = BODY_STRUCT + `
@group(0) @binding(0) var<storage, read> bodiesIn: array<Body>;
@group(0) @binding(1) var<storage, read_write> bodiesOut: array<Body>;
@group(0) @binding(2) var<uniform> params: Params;

var<workgroup> tilePos: array<vec4f, ${WORKGROUP_SIZE}>;
var<workgroup> tileMass: array<f32, ${WORKGROUP_SIZE}>;
var<workgroup> tileAlive: array<u32, ${WORKGROUP_SIZE}>;
var<workgroup> tileCooldown: array<f32, ${WORKGROUP_SIZE}>;

fn gravityFactor(cooldown: f32) -> f32 {
    if (cooldown <= 0.0) {
        return 1.0;
    }
    return clamp(1.0 - cooldown / 3.0, 0.0, 1.0);
}

@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(
    @builtin(local_invocation_id) lid: vec3u,
    @builtin(global_invocation_id) gid: vec3u
) {
    let i = gid.x;
    var me: Body;
    if (i < params.count) {
        me = bodiesIn[i];
    }

    var acc = vec3f(0.0, 0.0, 0.0);
    let tileCount = (params.count + ${WORKGROUP_SIZE - 1}u) / ${WORKGROUP_SIZE}u;

    for (var tile = 0u; tile < tileCount; tile++) {
        let j = tile * ${WORKGROUP_SIZE}u + lid.x;
        if (j < params.count) {
            let other = bodiesIn[j];
            tilePos[lid.x] = other.pos;
            tileMass[lid.x] = other.vel.w;
            tileAlive[lid.x] = other.info.x;
            tileCooldown[lid.x] = other.vel.z;
        } else {
            tileAlive[lid.x] = 0u;
        }
        workgroupBarrier();

        if (i < params.count && me.info.x == 1u) {
            for (var k = 0u; k < ${WORKGROUP_SIZE}u; k++) {
                let otherIndex = tile * ${WORKGROUP_SIZE}u + k;
                if (otherIndex >= params.count || otherIndex == i || tileAlive[k] == 0u) {
                    continue;
                }

                let delta = tilePos[k].xyz - me.pos.xyz;
                let r2 = dot(delta, delta);
                if (r2 < 1e-12) {
                    continue;
                }

                let r = sqrt(r2);
                let softened = r2 + params.softening * params.softening;
                let interaction = min(gravityFactor(me.vel.z), gravityFactor(tileCooldown[k]));
                let accel = params.gravity * tileMass[k] / softened * interaction;
                acc += accel * (delta / r);
            }
        }
        workgroupBarrier();
    }

    if (i >= params.count) {
        return;
    }
    if (me.info.x == 0u) {
        bodiesOut[i] = me;
        return;
    }

    var vel = me.vel.xy + acc.xy * params.dt;
    let speed = length(vel);
    let keepsExplosionSpeed = (me.info.y & 2u) != 0u;
    if (!keepsExplosionSpeed && me.vel.z <= 0.0 && speed > params.maxSpeed && speed > 0.0) {
        vel *= params.maxSpeed / speed;
    }

    let cooldown = max(me.vel.z - params.graceDt, 0.0);
    let pos = me.pos.xy + vel * params.dt;
    var alive = 1u;
    if (pos.x < params.minX || pos.x > params.maxX || pos.y < params.minY || pos.y > params.maxY) {
        alive = 0u;
    }

    bodiesOut[i] = Body(
        vec4f(pos, me.pos.z, me.pos.w),
        vec4f(vel, cooldown, me.vel.w),
        vec4u(alive, me.info.y, me.info.z, i)
    );
}
`;

const COLLIDE_SHADER = BODY_STRUCT + `
@group(0) @binding(0) var<storage, read> bodiesIn: array<Body>;
@group(0) @binding(1) var<storage, read_write> bodiesOut: array<Body>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) gid: vec3u) {
    let i = gid.x;
    if (i >= params.count) {
        return;
    }

    var me = bodiesIn[i];
    if (me.info.x == 0u) {
        bodiesOut[i] = me;
        return;
    }

    var absorber = i;
    var bestMass = me.vel.w;
    for (var j = 0u; j < params.count; j++) {
        if (j == i) {
            continue;
        }
        let other = bodiesIn[j];
        if (other.info.x == 0u || (me.vel.z > 0.0 && other.vel.z > 0.0)) {
            continue;
        }
        let delta = other.pos.xyz - me.pos.xyz;
        let dist = length(delta);
        if (dist < me.pos.w + other.pos.w) {
            if (other.vel.w > bestMass || (other.vel.w == bestMass && j < absorber)) {
                bestMass = other.vel.w;
                absorber = j;
            }
        }
    }

    if (absorber != i) {
        me.info.x = 0u;
        me.info.w = absorber;
    } else {
        me.info.w = i;
    }
    bodiesOut[i] = me;
}
`;

const ABSORB_SHADER = BODY_STRUCT + `
@group(0) @binding(0) var<storage, read> bodiesIn: array<Body>;
@group(0) @binding(1) var<storage, read_write> bodiesOut: array<Body>;
@group(0) @binding(2) var<uniform> params: Params;

fn rootIndex(start: u32) -> u32 {
    var current = start;
    for (var step = 0u; step < 32u; step++) {
        let body = bodiesIn[current];
        if (body.info.x == 1u || body.info.w == current) {
            return current;
        }
        current = body.info.w;
    }
    return current;
}

@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) gid: vec3u) {
    let i = gid.x;
    if (i >= params.count) {
        return;
    }

    var me = bodiesIn[i];
    if (me.info.x == 0u) {
        me.vel.w = 0.0;
        bodiesOut[i] = me;
        return;
    }

    var mass = me.vel.w;
    var momentum = me.vel.xyz * mass;
    var weightedPos = me.pos.xyz * mass;
    var keepsExplosionSpeed = (me.info.y & 2u) != 0u;

    for (var j = 0u; j < params.count; j++) {
        if (j == i) {
            continue;
        }
        let other = bodiesIn[j];
        if (other.info.x == 1u || other.vel.w <= 0.0) {
            continue;
        }
        if (rootIndex(j) != i) {
            continue;
        }
        mass += other.vel.w;
        momentum += other.vel.xyz * other.vel.w;
        weightedPos += other.pos.xyz * other.vel.w;
        if ((other.info.y & 2u) != 0u) {
            keepsExplosionSpeed = true;
        }
    }

    var vel = momentum / mass;
    var velXY = vel.xy;
    let speed = length(velXY);
    let cooldown = max(vel.z, 0.0);
    if (!keepsExplosionSpeed && cooldown <= 0.0 && speed > params.maxSpeed && speed > 0.0) {
        velXY *= params.maxSpeed / speed;
    }

    let radius = pow((3.0 * mass) / (4.0 * 3.14159265 * params.density), 1.0 / 3.0);
    var kind = me.info.y & 1u;
    if (mass >= params.deathstarMass) {
        kind = 1u;
    }
    if (keepsExplosionSpeed) {
        kind = kind | 2u;
    }

    bodiesOut[i] = Body(
        vec4f(weightedPos / mass, radius),
        vec4f(velXY, cooldown, mass),
        vec4u(1u, kind, me.info.z, i)
    );
}
`;

const COMPACT_SHADER = BODY_STRUCT + `
@group(0) @binding(0) var<storage, read> bodiesIn: array<Body>;
@group(0) @binding(1) var<storage, read_write> bodiesOut: array<Body>;
@group(0) @binding(2) var<storage, read_write> compactCount: atomic<u32>;
@group(0) @binding(3) var<uniform> params: Params;

@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) gid: vec3u) {
    let i = gid.x;
    if (i >= params.count) {
        return;
    }
    let body = bodiesIn[i];
    if (body.info.x == 1u) {
        let dst = atomicAdd(&compactCount, 1u);
        bodiesOut[dst] = body;
    }
}
`;

const RENDER_SHADER = `
struct Body {
    pos: vec4f,
    vel: vec4f,
    info: vec4u,
};

struct RenderParams {
    width: f32,
    height: f32,
    stroke: f32,
    _pad: f32,
};

@group(0) @binding(0) var<storage, read> bodies: array<Body>;
@group(0) @binding(1) var<uniform> renderParams: RenderParams;

struct VSOut {
    @builtin(position) position: vec4f,
    @location(0) local: vec2f,
    @location(1) radius: f32,
    @location(2) kind: f32,
};

@vertex
fn vs(@builtin(vertex_index) vertexIndex: u32, @builtin(instance_index) instanceIndex: u32) -> VSOut {
    var corners = array<vec2f, 6>(
        vec2f(-1.0, -1.0),
        vec2f( 1.0, -1.0),
        vec2f(-1.0,  1.0),
        vec2f(-1.0,  1.0),
        vec2f( 1.0, -1.0),
        vec2f( 1.0,  1.0)
    );

    let body = bodies[instanceIndex];
    var out: VSOut;
    if (body.info.x == 0u) {
        out.position = vec4f(2.0, 2.0, 0.0, 1.0);
        out.local = vec2f(0.0, 0.0);
        out.radius = 0.0;
        out.kind = 0.0;
        return out;
    }

    let pad = body.pos.w + renderParams.stroke + 1.0;
    let corner = corners[vertexIndex];
    let pixel = body.pos.xy + corner * pad;
    let clip = vec2f(
        (pixel.x / renderParams.width) * 2.0 - 1.0,
        1.0 - (pixel.y / renderParams.height) * 2.0
    );

    out.position = vec4f(clip, 0.0, 1.0);
    out.local = corner * pad;
    out.radius = body.pos.w;
    out.kind = f32(body.info.y);
    return out;
}

@fragment
fn fs(in: VSOut) -> @location(0) vec4f {
    let dist = length(in.local);
    let inner = max(in.radius - renderParams.stroke, 0.0);
    if (dist > in.radius || dist < inner) {
        discard;
    }
    if ((u32(in.kind) & 1u) == 1u) {
        return vec4f(1.0, 0.0, 0.0, 1.0);
    }
    return vec4f(0.816, 0.816, 0.816, 1.0);
}
`;

class GpuEngine {
    constructor() {
        this.ready = false;
        this.device = null;
        this.context = null;
        this.format = null;
        this.capacity = 0;
        this.canvas = null;
        this.slotCount = 0;
        this.lastAliveCount = 0;
        this.pendingSpawns = [];
        this.srcIsA = true;
        this.bodyBufferA = null;
        this.bodyBufferB = null;
        this.stagingBuffer = null;
        this.countBuffer = null;
        this.countStaging = null;
        this.uniformBuffer = null;
        this.renderUniformBuffer = null;
        this.integratePipeline = null;
        this.collidePipeline = null;
        this.absorbPipeline = null;
        this.compactPipeline = null;
        this.compactBindAB = null;
        this.compactBindBA = null;
        this.renderPipeline = null;
        this.integrateBindAB = null;
        this.integrateBindBA = null;
        this.collideBindAB = null;
        this.collideBindBA = null;
        this.absorbBindAB = null;
        this.absorbBindBA = null;
        this.countBindA = null;
        this.countBindB = null;
        this.renderBindGroupA = null;
        this.renderBindGroupB = null;
        this.packed = new ArrayBuffer(0);
        this.packedF32 = new Float32Array(0);
        this.packedU32 = new Uint32Array(0);
        this.gpuLock = Promise.resolve();
    }

    enqueue(task) {
        const run = this.gpuLock.then(task, task);
        this.gpuLock = run.catch(() => {});
        return run;
    }

    async init(canvas) {
        if (!navigator.gpu) {
            throw new Error('WebGPU indisponivel neste navegador');
        }

        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) {
            throw new Error('Nenhum adapter WebGPU encontrado');
        }

        this.device = await adapter.requestDevice();
        this.canvas = canvas;
        this.context = canvas.getContext('webgpu');
        if (!this.context) {
            throw new Error('Nao foi possivel criar o contexto WebGPU');
        }

        this.format = navigator.gpu.getPreferredCanvasFormat();
        this.context.configure({
            device: this.device,
            format: this.format,
            alphaMode: 'opaque'
        });

        this.uniformBuffer = this.device.createBuffer({
            size: UNIFORM_BYTES,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });
        this.renderUniformBuffer = this.device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });
        this.countBuffer = this.device.createBuffer({
            size: 4,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
        });
        this.countStaging = this.device.createBuffer({
            size: 4,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
        });

        this.integratePipeline = this.createComputePipeline(INTEGRATE_SHADER);
        this.collidePipeline = this.createComputePipeline(COLLIDE_SHADER);
        this.absorbPipeline = this.createComputePipeline(ABSORB_SHADER);
        this.compactPipeline = this.createComputePipeline(COMPACT_SHADER);

        const renderModule = this.device.createShaderModule({ code: RENDER_SHADER });
        this.renderPipeline = this.device.createRenderPipeline({
            layout: 'auto',
            vertex: { module: renderModule, entryPoint: 'vs' },
            fragment: {
                module: renderModule,
                entryPoint: 'fs',
                targets: [{ format: this.format }]
            },
            primitive: { topology: 'triangle-list' }
        });

        this.ensureCapacity(1024);
        this.ready = true;
    }

    createComputePipeline(code) {
        const module = this.device.createShaderModule({ code });
        return this.device.createComputePipeline({
            layout: 'auto',
            compute: { module, entryPoint: 'main' }
        });
    }

    createPingBindGroups(pipeline) {
        return {
            ab: this.device.createBindGroup({
                layout: pipeline.getBindGroupLayout(0),
                entries: [
                    { binding: 0, resource: { buffer: this.bodyBufferA } },
                    { binding: 1, resource: { buffer: this.bodyBufferB } },
                    { binding: 2, resource: { buffer: this.uniformBuffer } }
                ]
            }),
            ba: this.device.createBindGroup({
                layout: pipeline.getBindGroupLayout(0),
                entries: [
                    { binding: 0, resource: { buffer: this.bodyBufferB } },
                    { binding: 1, resource: { buffer: this.bodyBufferA } },
                    { binding: 2, resource: { buffer: this.uniformBuffer } }
                ]
            })
        };
    }

    ensureCapacity(count) {
        if (count <= this.capacity) {
            return;
        }

        let capacity = Math.max(1024, this.capacity);
        while (capacity < count) {
            capacity *= 2;
        }

        const oldA = this.bodyBufferA;
        const oldB = this.bodyBufferB;
        const oldCapacity = this.capacity;
        this.capacity = capacity;
        const size = capacity * BODY_BYTES;

        this.bodyBufferA = this.device.createBuffer({
            size,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
        });
        this.bodyBufferB = this.device.createBuffer({
            size,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
        });
        this.stagingBuffer = this.device.createBuffer({
            size,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
        });

        if (oldA && oldCapacity > 0 && this.slotCount > 0) {
            const encoder = this.device.createCommandEncoder();
            const copyBytes = Math.min(this.slotCount, oldCapacity) * BODY_BYTES;
            encoder.copyBufferToBuffer(oldA, 0, this.bodyBufferA, 0, copyBytes);
            encoder.copyBufferToBuffer(oldB, 0, this.bodyBufferB, 0, copyBytes);
            this.device.queue.submit([encoder.finish()]);
        }

        const integrate = this.createPingBindGroups(this.integratePipeline);
        const collide = this.createPingBindGroups(this.collidePipeline);
        const absorb = this.createPingBindGroups(this.absorbPipeline);
        this.integrateBindAB = integrate.ab;
        this.integrateBindBA = integrate.ba;
        this.collideBindAB = collide.ab;
        this.collideBindBA = collide.ba;
        this.absorbBindAB = absorb.ab;
        this.absorbBindBA = absorb.ba;

        this.compactBindAB = this.device.createBindGroup({
            layout: this.compactPipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.bodyBufferA } },
                { binding: 1, resource: { buffer: this.bodyBufferB } },
                { binding: 2, resource: { buffer: this.countBuffer } },
                { binding: 3, resource: { buffer: this.uniformBuffer } }
            ]
        });
        this.compactBindBA = this.device.createBindGroup({
            layout: this.compactPipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.bodyBufferB } },
                { binding: 1, resource: { buffer: this.bodyBufferA } },
                { binding: 2, resource: { buffer: this.countBuffer } },
                { binding: 3, resource: { buffer: this.uniformBuffer } }
            ]
        });
        this.renderBindGroupA = this.device.createBindGroup({
            layout: this.renderPipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.bodyBufferA } },
                { binding: 1, resource: { buffer: this.renderUniformBuffer } }
            ]
        });
        this.renderBindGroupB = this.device.createBindGroup({
            layout: this.renderPipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.bodyBufferB } },
                { binding: 1, resource: { buffer: this.renderUniformBuffer } }
            ]
        });

        this.packed = new ArrayBuffer(size);
        this.packedF32 = new Float32Array(this.packed);
        this.packedU32 = new Uint32Array(this.packed);
    }

    packBody(body, packedIndex, slotIndex) {
        const o = packedIndex * BODY_FLOATS;
        this.packedF32[o] = body.x;
        this.packedF32[o + 1] = body.y;
        this.packedF32[o + 2] = body.z || 0;
        this.packedF32[o + 3] = body.radius;
        this.packedF32[o + 4] = body.vx;
        this.packedF32[o + 5] = body.vy;
        this.packedF32[o + 6] = body.vz || 0;
        this.packedF32[o + 7] = body.mass;
        this.packedU32[o + 8] = 1;
        this.packedU32[o + 9] = body.kind || 0;
        this.packedU32[o + 10] = body.id || 0;
        this.packedU32[o + 11] = slotIndex;
    }

    currentBuffer() {
        return this.srcIsA ? this.bodyBufferA : this.bodyBufferB;
    }

    queueSpawn(body) {
        this.pendingSpawns.push(body);
        this.lastAliveCount += 1;
    }

    flushSpawns() {
        if (!this.pendingSpawns.length) {
            return;
        }

        const start = this.slotCount;
        const spawnCount = this.pendingSpawns.length;
        this.ensureCapacity(start + spawnCount);
        this.packedF32.fill(0);
        this.packedU32.fill(0);
        for (let i = 0; i < spawnCount; i++) {
            this.packBody(this.pendingSpawns[i], i, start + i);
        }
        this.device.queue.writeBuffer(
            this.currentBuffer(),
            start * BODY_BYTES,
            this.packed,
            0,
            spawnCount * BODY_BYTES
        );
        this.slotCount = start + spawnCount;
        this.pendingSpawns = [];
    }

    writeSimUniforms(params) {
        const uniform = new ArrayBuffer(UNIFORM_BYTES);
        const u32 = new Uint32Array(uniform);
        const f32 = new Float32Array(uniform);
        u32[0] = this.slotCount;
        f32[4] = params.dt;
        f32[5] = params.gravity;
        f32[6] = params.softening;
        f32[7] = params.maxSpeed;
        f32[8] = params.minX;
        f32[9] = params.maxX;
        f32[10] = params.minY;
        f32[11] = params.maxY;
        f32[12] = params.density;
        f32[13] = params.deathstarMass;
        f32[14] = params.graceDt != null ? params.graceDt : params.dt;
        this.device.queue.writeBuffer(this.uniformBuffer, 0, uniform);
    }

    dispatchCompute(encoder, pipeline, bindAB, bindBA) {
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, this.srcIsA ? bindAB : bindBA);
        pass.dispatchWorkgroups(Math.ceil(Math.max(this.slotCount, 1) / WORKGROUP_SIZE));
        pass.end();
        this.srcIsA = !this.srcIsA;
    }

    async frame(params, simulate) {
        this.flushSpawns();
        this.writeSimUniforms(params);

        if (simulate && this.slotCount > 0) {
            const encoder = this.device.createCommandEncoder();
            this.dispatchCompute(encoder, this.integratePipeline, this.integrateBindAB, this.integrateBindBA);
            this.dispatchCompute(encoder, this.collidePipeline, this.collideBindAB, this.collideBindBA);
            this.dispatchCompute(encoder, this.absorbPipeline, this.absorbBindAB, this.absorbBindBA);

            encoder.clearBuffer(this.countBuffer);
            const compactPass = encoder.beginComputePass();
            compactPass.setPipeline(this.compactPipeline);
            compactPass.setBindGroup(0, this.srcIsA ? this.compactBindAB : this.compactBindBA);
            compactPass.dispatchWorkgroups(Math.ceil(this.slotCount / WORKGROUP_SIZE));
            compactPass.end();
            this.srcIsA = !this.srcIsA;
            encoder.copyBufferToBuffer(this.countBuffer, 0, this.countStaging, 0, 4);
            this.device.queue.submit([encoder.finish()]);

            await this.countStaging.mapAsync(GPUMapMode.READ);
            const mapped = this.countStaging.getMappedRange();
            const aliveCount = new Uint32Array(mapped.slice(0))[0];
            this.countStaging.unmap();
            this.slotCount = aliveCount;
            await this.applyExplosions(params);
        }

        this.flushSpawns();
        this.lastAliveCount = this.slotCount;

        const renderUniform = new Float32Array([
            this.canvas.width,
            this.canvas.height,
            1.25,
            0
        ]);
        this.device.queue.writeBuffer(this.renderUniformBuffer, 0, renderUniform);

        const encoder = this.device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
            colorAttachments: [{
                view: this.context.getCurrentTexture().createView(),
                clearValue: { r: 0.0, g: 0.0, b: 0.0, a: 1 },
                loadOp: 'clear',
                storeOp: 'store'
            }]
        });
        pass.setPipeline(this.renderPipeline);
        pass.setBindGroup(0, this.srcIsA ? this.renderBindGroupA : this.renderBindGroupB);
        if (this.slotCount) {
            pass.draw(6, this.slotCount);
        }
        pass.end();
        this.device.queue.submit([encoder.finish()]);
    }

    resize() {
        return this.enqueue(() => {
            this.context.configure({
                device: this.device,
                format: this.format,
                alphaMode: 'opaque'
            });
            return this.frame({
                dt: 0,
                gravity: 0,
                softening: 1,
                maxSpeed: 1,
                minX: 0,
                maxX: 0,
                minY: 0,
                maxY: 0,
                density: 1,
                deathstarMass: 1
            }, false);
        });
    }

    render() {
        return this.enqueue(() => this.frame({
            dt: 0,
            gravity: 0,
            softening: 1,
            maxSpeed: 1,
            minX: 0,
            maxX: 0,
            minY: 0,
            maxY: 0,
            density: 1,
            deathstarMass: 1
        }, false));
    }

    step(params) {
        return this.enqueue(() => this.frame(params, true));
    }

    clear() {
        this.pendingSpawns = [];
        this.slotCount = 0;
        this.lastAliveCount = 0;
        this.srcIsA = true;
        return this.render();
    }

    removeBodyAt(x, y, pickPadding = 4) {
        return this.enqueue(() => this.removeBodyAtNow(x, y, pickPadding));
    }

    async removeBodyAtNow(x, y, pickPadding) {
        const bodies = await this.readBodiesNow();
        let hitIndex = -1;
        let hitDistance = Infinity;

        for (let i = 0; i < bodies.length; i++) {
            const body = bodies[i];
            const dx = body.x - x;
            const dy = body.y - y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (distance <= body.radius + pickPadding && distance < hitDistance) {
                hitIndex = i;
                hitDistance = distance;
            }
        }

        if (hitIndex < 0) {
            return false;
        }

        bodies.splice(hitIndex, 1);
        this.slotCount = bodies.length;
        this.lastAliveCount = bodies.length;

        if (bodies.length) {
            this.ensureCapacity(bodies.length);
            this.packedF32.fill(0);
            this.packedU32.fill(0);
            for (let i = 0; i < bodies.length; i++) {
                this.packBody(bodies[i], i, i);
            }
            this.device.queue.writeBuffer(
                this.currentBuffer(),
                0,
                this.packed,
                0,
                bodies.length * BODY_BYTES
            );
        }

        await this.frame({
            dt: 0,
            gravity: 0,
            softening: 1,
            maxSpeed: 1,
            minX: 0,
            maxX: 0,
            minY: 0,
            maxY: 0,
            density: 1,
            deathstarMass: 1
        }, false);
        return true;
    }

    async applyExplosions(params) {
        const explosionMass = params.explosionMass || 0;
        const fragmentCount = params.explosionFragments || 0;
        if (explosionMass <= 0 || fragmentCount <= 0 || !this.slotCount) {
            return;
        }

        const bodies = await this.readBodiesNow();
        const survivors = [];
        const fragments = [];

        for (const body of bodies) {
            if (body.mass < explosionMass) {
                survivors.push(body);
                continue;
            }

            const pieceMass = body.mass / fragmentCount;
            const radius = Math.pow((3 * pieceMass) / (4 * Math.PI * params.density), 1 / 3);
            const kind = (pieceMass >= params.deathstarMass ? 1 : 0) | 2;
            const neighborAngle = (2 * Math.PI) / fragmentCount;
            const cooldown = 3;
            const comX = body.x;
            const comY = body.y;
            const spawnRadius = Math.max(body.radius, radius);

            for (let i = 0; i < fragmentCount; i++) {
                const angle = neighborAngle * i;
                const dirX = Math.cos(angle);
                const dirY = Math.sin(angle);
                fragments.push({
                    x: comX + dirX * spawnRadius,
                    y: comY + dirY * spawnRadius,
                    z: 0,
                    radius,
                    vx: body.vx + dirX * params.explosionSpeed,
                    vy: body.vy + dirY * params.explosionSpeed,
                    vz: cooldown,
                    mass: pieceMass,
                    kind,
                    id: params.nextId ? params.nextId() : 0
                });
            }
        }

        if (!fragments.length) {
            return;
        }

        this.slotCount = survivors.length;
        if (survivors.length) {
            this.ensureCapacity(survivors.length);
            this.packedF32.fill(0);
            this.packedU32.fill(0);
            for (let i = 0; i < survivors.length; i++) {
                this.packBody(survivors[i], i, i);
            }
            this.device.queue.writeBuffer(
                this.currentBuffer(),
                0,
                this.packed,
                0,
                survivors.length * BODY_BYTES
            );
        }

        for (const fragment of fragments) {
            this.queueSpawn(fragment);
        }
    }

    readBodies() {
        return this.enqueue(() => this.readBodiesNow());
    }

    async readBodiesNow() {
        this.flushSpawns();
        if (!this.slotCount) {
            return [];
        }

        const encoder = this.device.createCommandEncoder();
        encoder.copyBufferToBuffer(this.currentBuffer(), 0, this.stagingBuffer, 0, this.slotCount * BODY_BYTES);
        this.device.queue.submit([encoder.finish()]);
        await this.stagingBuffer.mapAsync(GPUMapMode.READ, 0, this.slotCount * BODY_BYTES);
        const mapped = this.stagingBuffer.getMappedRange(0, this.slotCount * BODY_BYTES);
        const copy = mapped.slice(0);
        this.stagingBuffer.unmap();

        const f = new Float32Array(copy);
        const u = new Uint32Array(copy);
        const result = [];
        for (let i = 0; i < this.slotCount; i++) {
            const o = i * BODY_FLOATS;
            if (u[o + 8] !== 1) {
                continue;
            }
            result.push({
                x: f[o],
                y: f[o + 1],
                z: f[o + 2],
                radius: f[o + 3],
                vx: f[o + 4],
                vy: f[o + 5],
                vz: f[o + 6],
                mass: f[o + 7],
                kind: u[o + 9],
                id: u[o + 10]
            });
        }
        return result;
    }
}
