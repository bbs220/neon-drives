import { useTweakpane } from "../../../hooks/useTweakpane";
import TrackPieceCurve2x2 from "./TrackPieceCurve2x2";
import TrackPieceStraight from "./TrackPieceStraight";
import TrackPieceCorner from "./TrackPieceCorner";

// interactive tweakpane inspector and showroom for modular track pieces
const TrackPiecePreviewer = () => {
  const params = useTweakpane(
    { title: "🔍 Track Inspector", expanded: true },
    {
      visible: { value: true, label: "show inspector" },
      selectedPiece: {
        value: "corner",
        options: {
          "2x2 sweeping drift curve": "curve2x2",
          "1x1 straight road": "straight",
          "1x1 tight corner": "corner",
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
    <group position={[0, 0, 0]} rotation={[0, rotY, 0]}>
      {/* inspect selected piece with live rotation and barrier toggles */}
      {params.selectedPiece === "curve2x2" && (
        <TrackPieceCurve2x2 showBarriers={barriers} />
      )}
      {params.selectedPiece === "straight" && (
        <TrackPieceStraight showBarriers={barriers} />
      )}
      {params.selectedPiece === "corner" && (
        <TrackPieceCorner showBarriers={barriers} />
      )}
    </group>
  );
};

export default TrackPiecePreviewer;
