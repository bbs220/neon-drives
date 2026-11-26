import { useTweakpane } from "../../../hooks/useTweakpane";
import TrackPieceCurve2x2 from "./TrackPieceCurve2x2";
import TrackPieceStraight from "./TrackPieceStraight";
import TrackPieceCorner from "./TrackPieceCorner";
import TrackPieceTJunction from "./TrackPieceTJunction";
import TrackPieceCrossroad from "./TrackPieceCrossroad";
import TrackPieceDeadEnd from "./TrackPieceDeadEnd";
import TrackPieceRampUp from "./TrackPieceRampUp";
import TrackPieceRampDown from "./TrackPieceRampDown";
import TrackPieceEmpty from "./TrackPieceEmpty";

// interactive tweakpane inspector and showroom for modular track pieces
const TrackPiecePreviewer = () => {
  const params = useTweakpane(
    { title: "🔍 Track Inspector", expanded: true },
    {
      visible: { value: true, label: "show inspector" },
      mode: {
        value: "showroom",
        options: {
          "single piece": "single",
          "full showroom grid": "showroom",
        },
        label: "display mode",
      },
      selectedPiece: {
        value: "curve2x2",
        options: {
          "2x2 sweeping drift curve": "curve2x2",
          "1x1 straight road": "straight",
          "1x1 tight corner": "corner",
          "1x1 t junction": "tJunction",
          "1x1 crossroad": "crossroad",
          "1x1 dead end": "deadEnd",
          "1x1 ramp up (jump launch)": "rampUp",
          "1x1 ramp down (landing)": "rampDown",
          "1x1 empty lot": "empty",
        },
        label: "active piece",
      },
      rotationStep: {
        value: 0,
        options: {
          "0 deg": 0,
          "90 deg": Math.PI / 2,
          "180 deg": Math.PI,
          "270 deg": (Math.PI * 3) / 2,
        },
        label: "rotation",
      },
      showBarriers: { value: true, label: "crash barriers" },
    },
  );

  if (!params.visible) return null;

  const rotY = params.rotationStep as number;
  const barriers = params.showBarriers as boolean;

  return (
    // container holding single inspected piece or full showroom layout
    <group>
      {params.mode === "single" ? (
        // inspect selected piece with live rotation and barrier toggles
        <group position={[0, 0, 0]} rotation={[0, rotY, 0]}>
          {params.selectedPiece === "curve2x2" && (
            <TrackPieceCurve2x2 showBarriers={barriers} />
          )}
          {params.selectedPiece === "straight" && (
            <TrackPieceStraight showBarriers={barriers} />
          )}
          {params.selectedPiece === "corner" && (
            <TrackPieceCorner showBarriers={barriers} />
          )}
          {params.selectedPiece === "tJunction" && (
            <TrackPieceTJunction showBarriers={barriers} />
          )}
          {params.selectedPiece === "crossroad" && (
            <TrackPieceCrossroad showBarriers={barriers} />
          )}
          {params.selectedPiece === "deadEnd" && (
            <TrackPieceDeadEnd showBarriers={barriers} />
          )}
          {params.selectedPiece === "rampUp" && (
            <TrackPieceRampUp showBarriers={barriers} />
          )}
          {params.selectedPiece === "rampDown" && (
            <TrackPieceRampDown showBarriers={barriers} />
          )}
          {params.selectedPiece === "empty" && <TrackPieceEmpty />}
        </group>
      ) : (
        // showroom grid displaying all modular pieces side by side
        <group position={[0, 0, 0]}>
          {/* row one */}
          <TrackPieceCurve2x2 position={[-112, 0, -96]} showBarriers={barriers} />
          <TrackPieceStraight position={[16, 0, -96]} showBarriers={barriers} />
          <TrackPieceCorner position={[112, 0, -96]} showBarriers={barriers} />

          {/* row two */}
          <TrackPieceTJunction position={[-112, 0, 32]} showBarriers={barriers} />
          <TrackPieceCrossroad position={[16, 0, 32]} showBarriers={barriers} />
          <TrackPieceDeadEnd position={[112, 0, 32]} showBarriers={barriers} />

          {/* row three */}
          <TrackPieceRampUp position={[-112, 0, 128]} showBarriers={barriers} />
          <TrackPieceRampDown position={[16, 0, 128]} showBarriers={barriers} />
          <TrackPieceEmpty position={[112, 0, 128]} />
        </group>
      )}
    </group>
  );
};

export default TrackPiecePreviewer;
