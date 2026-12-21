// Local coordinates: Y is up, the animal faces -Z.
const Rig = {
    node(parent, x = 0, y = 0, z = 0) {
        const n = new THREE.Group();
        n.position.set(x, y, z);
        parent.add(n);
        return n;
    },
    paint(color, metalness = 0.08, roughness = 0.57) {
        return new THREE.MeshStandardMaterial({ color, roughness, metalness });
    },
    mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = m.receiveShadow = true;
        parent.add(m);
        return m;
    },
    oval(parent, mat, x, y, z, w, h, d) {
        const m = Rig.mesh(parent, new THREE.SphereGeometry(1, 14, 10), mat, x, y, z);
        m.scale.set(w, h, d);
        return m;
    },
    // Parallel transport keeps a tapered elliptical section from twisting at bends.
    sweep(parent, mat, rows, sides = 10) {
        const pts = rows.map((r) => new THREE.Vector3(...r.slice(0, 3)));
        const path = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.42);
        const steps = (rows.length - 1) * 3;
        const xyz = [],
            faces = [];
        let u = new THREE.Vector3(1, 0, 0);
        for (let j = 0; j <= steps; j++) {
            const t = j / steps,
                c = path.getPoint(t),
                axis = path.getTangent(t);
            if (Math.abs(axis.dot(u)) > 0.999) u.set(0, 1, 0);
            u.addScaledVector(axis, -axis.dot(u)).normalize();
            const v = axis.clone().cross(u);
            const a = rows[Math.floor(j / 3)],
                b = rows[Math.ceil(j / 3)];
            const w = THREE.MathUtils.lerp(a[3], b[3], (j % 3) / 3);
            const h = THREE.MathUtils.lerp(a[4] ?? a[3], b[4] ?? b[3], (j % 3) / 3);
            for (let i = 0; i < sides; i++) {
                const angle = (2 * Math.PI * i) / sides;
                const p = c
                    .clone()
                    .addScaledVector(u, w * Math.cos(angle))
                    .addScaledVector(v, h * Math.sin(angle));
                xyz.push(...p.toArray());
                const f = j * sides + i,
                    g = j * sides + ((i + 1) % sides);
                if (j) faces.push(f - sides, g - sides, g, f - sides, g, f);
            }
        }
        const last = steps * sides;
        for (let i = 1; i < sides - 1; i++) faces.push(0, i + 1, i, last, last + i, last + i + 1);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
        geo.setIndex(faces);
        geo.computeVertexNormals();
        return Rig.mesh(parent, geo, mat);
    },
    cloth(parent, mat, w, h) {
        const geo = new THREE.PlaneGeometry(1, 1, w, h);
        geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
        const mesh = Rig.mesh(parent, geo, mat);
        mesh.frustumCulled = false;
        return (sample) => {
            const pos = geo.attributes.position;
            for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) pos.setXYZ(j * (w + 1) + i, ...sample(i / w, j / h));
            pos.needsUpdate = true;
            geo.computeVertexNormals();
        };
    },
    // Merge rigid parts only within one bone. Leave animated cloth buffers intact.
    batch(root) {
        const groups=new Map();
        for(const obj of root.children){
            if(obj.isGroup) Rig.batch(obj);
            if(!obj.isMesh || obj.geometry.attributes.position.usage===THREE.DynamicDrawUsage)continue;
            if(!groups.has(obj.material))groups.set(obj.material,[]);
            groups.get(obj.material).push(obj);
        }
        for(const [mat,parts] of groups){
            if(parts.length<2)continue;
            const xyz=[],normals=[],indices=[];
            for(const part of parts){
                part.updateMatrix();
                const geo=part.geometry;
                geo.applyMatrix4(part.matrix);
                const start=xyz.length/3;
                xyz.push(...geo.attributes.position.array);
                normals.push(...geo.attributes.normal.array);
                for(const i of geo.index.array)indices.push(start+i);
                root.remove(part);
                geo.dispose();
            }
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
            g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
            g.setIndex(indices);
            Rig.mesh(root,g,mat);
        }
    },
    dispose(root) {
        const mats = new Set();
        root.traverse((o) => {
            if (o.isMesh) o.geometry.dispose();
            if (o.material) mats.add(o.material);
        });
        mats.forEach((m) => {
            m.map?.dispose();
            m.dispose();
        });
        root.clear();
    },
};
