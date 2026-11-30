import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// one by one multi level overpass bridge crossing ground east west road
const TrackPieceOverpassBridge = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="overpassBridge" {...props} />
);

export default TrackPieceOverpassBridge;
