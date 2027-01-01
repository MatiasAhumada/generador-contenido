import { cartoonAnimation, type CartoonAnimation } from "@/schemas/automatic-short.schema";
import { visualHash } from "./visual-plan";
import { StageFailure } from "@/server/errors/job-errors";
import { motionPlan } from "@/schemas/motion.schema";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { stepOutputs, stepParams } from "./context";

export function resolvedMotionPlan(project: ProjectDetails) {
  return motionPlan.safeParse(stepParams(project, "callouts").plan_movimiento ?? stepParams(project, "assets").plan_movimiento ?? stepOutputs(project, "guion").plan_movimiento ?? stepOutputs(project, "assets").plan_movimiento);
}

interface CartoonBase {
  planned: Omit<CartoonAnimation, "personajes">;
  characters: CartoonAnimation["personajes"];
  bloque: string;
  texto: string;
  t_in: number;
  t_out: number;
  frame: { path?: string; checksum?: string };
}

function phases(count: number, index: number) {
  if (!index) return ["accion"];
  if (count === 4) return ["anticipacion", "accion", "reaccion"];
  return ["accion", "reaccion"];
}

export function premiumCartoonShots(bases: CartoonBase[]) {
  if (![4, 6].includes(bases.length)) throw new StageFailure("CARTOON_SCENES_INVALID", "Se requieren cuatro o seis bases.");
  let sequence = 0;
  return bases.flatMap((base, index) => {
    const { planned, frame, characters } = base;
    const direction = planned.direccion;
    if (!direction || !frame.path || !frame.checksum) throw new StageFailure("EDITORIAL_SCENE_FRAME_REQUIRED", "Falta la dirección o la base aprobada.");
    const beats = phases(bases.length, index);
    const boundary = (position: number) => {
      if (position === beats.length) return base.t_out;
      return base.t_in + (base.t_out - base.t_in) * position / beats.length;
    };
    return beats.map((phase, position) => {
      const reaction = phase === "reaccion";
      const id = `S${String(++sequence).padStart(3, "0")}`;
      const camera = { ...direction.camara, movimiento: "acercar", inicio_s: 0, fin_s: 4.8, intensidad: .055 };
      if (reaction) camera.plano = "detalle";
      if (phase === "anticipacion") camera.plano = "abierto";
      const cast = planned.elenco.map(actor => {
        if (phase === "anticipacion") return { ...actor, gesto: "pensar", mirada: "objeto" };
        if (reaction) return { ...actor, gesto: index === bases.length - 1 ? "sonreir" : "sorpresa", mirada: "frente" };
        return actor;
      });
      let action = planned.accion;
      if (reaction) action = planned.reaccion;
      if (phase === "anticipacion") action = planned.estado_antes;
      const animation = cartoonAnimation.parse({
        ...planned, id, personajes: characters, elenco: cast, arte: "caricatura", corte: "corte",
        accion: action,
        direccion: { ...direction, camara: camera },
      });
      return {
        id, base: planned.id, fase: phase, bloque: base.bloque, texto: base.texto,
        t_in: boundary(position), t_out: boundary(position + 1), direccion: animation.accion,
        imagen: frame.path, referencia_huella: frame.checksum, checksum: frame.checksum,
        animacion: animation, huella: visualHash({ animation, checksum: frame.checksum }),
      };
    });
  });
}
