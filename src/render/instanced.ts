import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, type BufferGeometry, type Material, type Object3D } from 'three';

/**
 * Un modèle dessiné en un seul appel pour toutes ses copies. On remplit la
 * liste à chaque image : begin(), push() autant que nécessaire, end().
 */
export class InstancedModel {
  mesh!: InstancedMesh;
  count = 0;
  private team!: InstancedBufferAttribute;
  private anim!: InstancedBufferAttribute;

  constructor(
    private parent: Object3D,
    private geometry: BufferGeometry,
    private material: Material,
    private capacity = 64,
    private castShadow = true,
    private receiveShadow = false,
  ) {
    this.allocate();
  }

  private allocate(): void {
    const old = this.mesh as InstancedMesh | undefined;
    const team = new InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4);
    const anim = new InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4);
    team.setUsage(DynamicDrawUsage);
    anim.setUsage(DynamicDrawUsage);
    const geometry = this.geometry.clone();
    geometry.setAttribute('iTeam', team);
    geometry.setAttribute('iAnim', anim);
    const mesh = new InstancedMesh(geometry, this.material, this.capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = this.receiveShadow;
    if (old) {
      (mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
      (team.array as Float32Array).set(this.team.array as Float32Array);
      (anim.array as Float32Array).set(this.anim.array as Float32Array);
      this.parent.remove(old);
      old.geometry.dispose();
      old.dispose();
    }
    this.mesh = mesh;
    this.team = team;
    this.anim = anim;
    this.parent.add(mesh);
  }

  begin(): void {
    this.count = 0;
  }

  /**
   * (dx, dz) : direction de l'avant du modèle. `bright` négatif active la coupe
   * de chantier, `a` à `d` alimentent les animations (voir modelMaterial).
   * `roll` lève le nez, `bank` incline sur le côté.
   */
  push(
    x: number, y: number, z: number, dx: number, dz: number,
    sx: number, sy: number, sz: number,
    r: number, g: number, b: number, bright: number,
    a = 0, b2 = 0, c = 0, d = 0, roll = 0, bank = 0,
  ): void {
    if (this.count >= this.capacity) {
      this.capacity *= 2;
      this.allocate();
    }
    const i = this.count++;
    const m = this.mesh.instanceMatrix.array as Float32Array;
    const o = i * 16;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    m[o] = dx * cr * sx;
    m[o + 1] = sr * sx;
    m[o + 2] = dz * cr * sx;
    m[o + 3] = 0;
    m[o + 4] = -dx * sr * sy;
    m[o + 5] = cr * sy;
    m[o + 6] = -dz * sr * sy;
    m[o + 7] = 0;
    m[o + 8] = -dz * sz;
    m[o + 9] = 0;
    m[o + 10] = dx * sz;
    m[o + 11] = 0;
    if (bank !== 0) {
      const cb = Math.cos(bank);
      const sb = Math.sin(bank);
      for (let k = 0; k < 3; k++) {
        const up = m[o + 4 + k];
        const side = m[o + 8 + k];
        m[o + 4 + k] = up * cb + side * sb;
        m[o + 8 + k] = side * cb - up * sb;
      }
    }
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    const t = this.team.array as Float32Array;
    const n = this.anim.array as Float32Array;
    const q = i * 4;
    t[q] = r;
    t[q + 1] = g;
    t[q + 2] = b;
    t[q + 3] = bright;
    n[q] = a;
    n[q + 1] = b2;
    n[q + 2] = c;
    n[q + 3] = d;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.team.needsUpdate = true;
    this.anim.needsUpdate = true;
  }
}
