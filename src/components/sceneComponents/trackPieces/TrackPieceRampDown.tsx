import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// modular landing ramp descending eight meters down to ground level
const TrackPieceRampDown = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="rampDown" {...props} />
);

export default TrackPieceRampDown;
