import { Companion } from "./Companion";
import type { CompanionAnimation } from "./companion.logic";
import { opsEmployeeAnimation, type OpsEmployee } from "./opsOverview.logic";
import { opsAddress } from "./opsSource";

/** A team member from the service, their companion acting out what they are doing. */
export function OpsCompanion(props: {
  base: string;
  employee: OpsEmployee;
  size: number;
  /** Instead of what they are doing, such as a wave hello. */
  animation?: CompanionAnimation;
  tile?: "fill" | "surface";
}) {
  const sheetUrl = opsAddress(props.base, props.employee.companion);
  return (
    <Companion
      employee={{
        id: props.employee.id,
        name: props.employee.name,
        ...(sheetUrl === undefined ? {} : { companion: { sheetUrl } }),
      }}
      animation={props.animation ?? opsEmployeeAnimation(props.employee.state)}
      size={props.size}
      seed={props.employee.id}
      label={props.employee.name}
      {...(props.tile === undefined ? {} : { tile: props.tile })}
    />
  );
}
