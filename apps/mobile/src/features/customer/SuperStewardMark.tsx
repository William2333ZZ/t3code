import Svg, { Circle, Path, Rect } from "react-native-svg";

/** SuperSteward's mark, drawn from `assets/supersteward/mark.svg`. */
export function SuperStewardMark(props: { readonly size: number }) {
  return (
    <Svg width={props.size} height={props.size} viewBox="0 0 128 128" accessible={false}>
      <Rect width={128} height={128} rx={28} fill="#18233A" />
      <Path
        d="M84 30 H58 a17 17 0 0 0 0 34 h12 a17 17 0 0 1 0 34 H44"
        fill="none"
        stroke="#F3EDE2"
        strokeWidth={13}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={92} cy={30} r={10} fill="#F2A541" />
      <Circle cx={36} cy={98} r={7.5} fill="#18233A" stroke="#F3EDE2" strokeWidth={6} />
    </Svg>
  );
}
