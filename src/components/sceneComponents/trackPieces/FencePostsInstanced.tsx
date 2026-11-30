import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { type typeFencePart, type typeFencePostTransform } from "./trackPieceUtils";

type typeFencePostsInstancedProps = {
  fenceParts: typeFencePart[];
  posts?: typeFencePostTransform[];
  matrices?: THREE.Matrix4[];
};

const tempDummy = new THREE.Object3D();

const nextCapacity = (count: number): number => {
  if (count <= 1) return 1;
  return 1 << Math.ceil(Math.log2(count));
};

// shared instanced renderer for modular track fence posts
const FencePostsInstanced = ({
  fenceParts,
  posts,
  matrices,
}: typeFencePostsInstancedProps) => {
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const count = matrices ? matrices.length : (posts?.length ?? 0);
  const capacity = nextCapacity(count);

  useLayoutEffect(() => {
    if (count === 0) return;

    for (let p = 0; p < fenceParts.length; p++) {
      const mesh = meshRefs.current[p];
      if (!mesh) continue;

      if (matrices) {
        for (let i = 0; i < count; i++) {
          mesh.setMatrixAt(i, matrices[i]);
        }
      } else if (posts) {
        for (let i = 0; i < count; i++) {
          const post = posts[i];
          tempDummy.position.set(post.pos[0], post.pos[1], post.pos[2]);
          tempDummy.rotation.set(0, post.rotY, 0);
          tempDummy.scale.set(1.4, 1.0, 1.4);
          tempDummy.updateMatrix();
          mesh.setMatrixAt(i, tempDummy.matrix);
        }
      }

      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [count, fenceParts, matrices, posts]);

  if (count === 0 || fenceParts.length === 0) return null;

  return (
    <>
      {fenceParts.map((part, pIdx) => (
        <instancedMesh
          key={`${pIdx}_${capacity}`}
          ref={(el) => {
            meshRefs.current[pIdx] = el;
          }}
          args={[part.geometry, part.material, capacity]}
          castShadow
          receiveShadow
        />
      ))}
    </>
  );
};

export default FencePostsInstanced;
