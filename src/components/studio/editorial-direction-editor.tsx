"use client";
import { z } from "zod";
import type { StudioStep } from "./api";
import type { EditorActions } from "@/interfaces/editor.interface";
import { EditorPanel,SaveButton } from "./editor-fields";
import { Textarea,Input } from "@/components/ui/input";
import { Field,FieldLabel } from "@/components/ui/field";
import { EditorFeedback } from "./editor-controls";
const scenes=z.array(z.object({id:z.string(),objeto:z.string(),accion:z.string(),reaccion:z.string()}));
const patches=z.record(z.string(),z.object({objeto:z.string(),accion:z.string(),reaccion:z.string()}));
export function EditorialDirectionEditor({step,actions}:{step:StudioStep;actions:EditorActions}){
 const list=scenes.safeParse(z.object({escenas:z.unknown()}).safeParse(step.salidas.direccion_automatica).data?.escenas).data??[];
 const edits=patches.safeParse(step.params.direccion_escenas).data??{};
 if(!list.length)return null;
 return <EditorPanel title="Acción y continuidad por plano" description="Guardar conserva la tarjeta y las exportaciones. Las bases de los planos modificados necesitarán actualización; no genera imágenes ni audio.">{list.map(scene=>{const value=edits[scene.id]??scene;return <form key={`${scene.id}-${JSON.stringify(value)}`} className="space-y-4" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void actions.save("pasos/guion/params",{params:{direccion_escenas:{...edits,[scene.id]:{objeto:String(data.get("objeto")),accion:String(data.get("accion")),reaccion:String(data.get("reaccion"))}}}},`Dirección ${scene.id} guardada.`);}}><h3 className="font-semibold">{scene.id}</h3><Field><FieldLabel htmlFor={`${scene.id}-objeto`}>Objeto protagonista</FieldLabel><Input id={`${scene.id}-objeto`} name="objeto" defaultValue={value.objeto} required maxLength={60} disabled={actions.busy}/></Field><Field><FieldLabel htmlFor={`${scene.id}-accion`}>Acción visible</FieldLabel><Textarea id={`${scene.id}-accion`} name="accion" defaultValue={value.accion} required maxLength={400} disabled={actions.busy}/></Field><Field><FieldLabel htmlFor={`${scene.id}-reaccion`}>Reacción</FieldLabel><Textarea id={`${scene.id}-reaccion`} name="reaccion" defaultValue={value.reaccion} required maxLength={300} disabled={actions.busy}/></Field><SaveButton busy={actions.busy}>Guardar dirección {scene.id}</SaveButton></form>;})}<EditorFeedback actions={actions} path="pasos/guion/params"/></EditorPanel>;
}
