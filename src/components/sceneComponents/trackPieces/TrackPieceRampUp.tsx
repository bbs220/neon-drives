import ModularTrackPiece from "./ModularTrackPiece";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// modular jump launch ramp climbing eight meters with completely open crest
const TrackPieceRampUp = (props: typeTrackPieceProps) => (
  <ModularTrackPiece pieceId="rampUp" {...props} />
);

export default TrackPieceRampUp;
