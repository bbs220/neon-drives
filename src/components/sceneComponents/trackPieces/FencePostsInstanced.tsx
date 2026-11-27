import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { type typeFencePart, type typeFencePostTransform } from "./trackPieceUtils";

type typeFencePostsInstancedProps = {
  fenceParts: typeFencePart[];
  posts: typeFencePostTransform[];
};

const tempDummy = new THREE.Object3D();

// shared instanced renderer for modular track fence posts
const FencePostsInstanced = ({ fenceParts, posts }: typeFencePostsInstancedProps) => {
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  useLayoutEffect(() => {
    if (posts.length === 0) return;

    for (let p = 0; p < fenceParts.length; p++) {
      const mesh = meshRefs.current[p];
      if (!mesh) continue;

      for (let i = 0; i < posts.length; i++) {
        const post = posts[i];
        tempDummy.position.set(post.pos[0], post.pos[1], post.pos[2]);
        tempDummy.rotation.set(0, post.rotY, 0);
        tempDummy.scale.set(1.4, 1.0, 1.4);
        tempDummy.updateMatrix();
        mesh.setMatrixAt(i, tempDummy.matrix);
      }

      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [fenceParts, posts]);

  if (posts.length === 0 || fenceParts.length === 0) return null;

  return (
    <>
      {fenceParts.map((part, pIdx) => (
        <instancedMesh
          key={pIdx}
          ref={(el) => {
            meshRefs.current[pIdx] = el;
          }}
          args={[part.geometry, part.material, posts.length]}
          castShadow
          receiveShadow
        />
      ))}
    </>
  );
};

export default FencePostsInstanced;
