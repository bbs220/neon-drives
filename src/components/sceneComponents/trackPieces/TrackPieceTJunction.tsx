import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// modular t junction piece connecting north east and south
const TrackPieceTJunction = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="tJunction" {...props} />
);

export default TrackPieceTJunction;
