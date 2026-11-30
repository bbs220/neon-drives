import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// modular dead end cul de sac piece
const TrackPieceDeadEnd = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="deadEnd" {...props} />
);

export default TrackPieceDeadEnd;
