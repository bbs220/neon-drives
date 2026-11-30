import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// two by two sweeping drift curve spanning one hundred twenty eight meters
const TrackPieceCurve2x2 = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="curve2x2" {...props} />
);

export default TrackPieceCurve2x2;
