import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// one by one tight street corner piece spanning sixty four meters
const TrackPieceCorner = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="corner" {...props} />
);

export default TrackPieceCorner;
