import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// one by one straight road piece spanning sixty four meters
const TrackPieceStraight = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="straight" {...props} />
);

export default TrackPieceStraight;
