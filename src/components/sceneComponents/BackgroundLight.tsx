import { Environment } from "@react-three/drei";
import { useTweakpane } from "../../hooks/useTweakpane";
import { bankHDR } from "../../utils/assetpaths";

// pre extract global keys to populate tweakpane environment dropdown
const envKeys = Object.keys(bankHDR) as (keyof typeof bankHDR)[];

// auto generate the tweakpane dropdown options directly from the asset bank
const envOptions = envKeys.reduce(
  (acc, key) => {
    acc[key] = key;
    return acc;
  },
  {} as Record<string, string>,
);

const BackgroundLight = () => {
  // configure debug tools with dynamic dropdown options
  const { activeEnvironment } = useTweakpane(
    { title: "☀️ Scene" },
    {
      activeEnvironment: {
        value: "skyNight",
        label: "environment",
        options: envOptions,
      },
    },
  );

  // load only active environment hdri to avoid fetching unused sky textures upfront
  const activeKey =
    (activeEnvironment as keyof typeof bankHDR) in bankHDR
      ? (activeEnvironment as keyof typeof bankHDR)
      : "skyNight";

  return (
    <Environment files={bankHDR[activeKey]} background backgroundBlurriness={0.8} />
  );
};

export default BackgroundLight;
