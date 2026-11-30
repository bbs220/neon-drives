import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// modular four way crossroad intersection piece
const TrackPieceCrossroad = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="crossroad" {...props} />
);

export default TrackPieceCrossroad;
