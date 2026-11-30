import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// one by two double apex chicane piece spanning sixty four by one hundred twenty eight meters
const TrackPieceChicane = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="chicane" {...props} />
);

export default TrackPieceChicane;
