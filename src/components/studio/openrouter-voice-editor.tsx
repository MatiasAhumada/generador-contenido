"use client";
import { useState } from "react";
import { z } from "zod";
import type { EditorActions } from "@/interfaces/editor.interface";
import { apiMessage, readApi, type StudioStep } from "./api";
import { EditorPanel, SaveButton, valueText } from "./editor-fields";
import { EditorSelect, EditorFeedback } from "./editor-controls";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, FieldLabel } from "@/components/ui/field";
const catalogSchema=z.object({voces:z.array(z.object({id:z.string(),nombre:z.string(),grupo:z.string()}))});
export function OpenRouterVoiceEditor({voice,actions}:{voice:StudioStep;actions:EditorActions}) {
 const [model,setModel]=useState(valueText(voice.params.modelo_openrouter,"elevenlabs/eleven-v4-turbo"));
 const [id,setId]=useState(valueText(voice.params.voz_openrouter,"sarah"));
 const [catalog,setCatalog]=useState<z.output<typeof catalogSchema>["voces"]>([]);
 const [error,setError]=useState("");const [loading,setLoading]=useState(false);
 async function load(){setLoading(true);setError("");try{setCatalog((await readApi(`/api/voces/openrouter?modelo=${encodeURIComponent(model)}`,catalogSchema)).voces);}catch(e){setError(apiMessage(e));}finally{setLoading(false);}}
 return <EditorPanel title="Voz de OpenRouter" description="Modelo y voz de esta tarjeta. Guardar no sintetiza ni cambia Cartesia."><form onSubmit={e=>{e.preventDefault();void actions.save("pasos/voz/params",{params:{proveedor:"openrouter",modelo_openrouter:model,voz_openrouter:id,modo:"manual"}},"Voz manual guardada. Generá solo Voz para aplicarla.");}} className="space-y-5">
 <Field><FieldLabel htmlFor="router-model">Modelo de voz</FieldLabel><EditorSelect id="router-model" value={model} onValueChange={next=>{setModel(next);setCatalog([]);}} options={[{value:"elevenlabs/eleven-v4-turbo",label:"Eleven v4 Turbo"},{value:"elevenlabs/eleven-v4",label:"Eleven v4"}]} disabled={actions.busy}/></Field>
 <Field><FieldLabel htmlFor="router-voice">Voz</FieldLabel><EditorSelect id="router-voice" value={id} onValueChange={setId} options={catalog.length?catalog.map(v=>({value:v.id,label:`${v.nombre} · ${v.grupo}`})):[{value:id,label:`${id} · guardada (consultá catálogo para cambiar)`}]} disabled={actions.busy}/></Field>
 <Button type="button" variant="outline" disabled={loading||actions.busy} onClick={()=>void load()}>{loading?"Consultando…":"Consultar catálogo de OpenRouter"}</Button>{error&&<Alert>{error}</Alert>}<EditorFeedback actions={actions} path="pasos/voz/params"/><div><SaveButton busy={actions.busy}>Guardar voz manual</SaveButton></div>
 </form><Button variant="outline" disabled={actions.busy} onClick={()=>void actions.run("generar",{tanda:"voz",modo:"pendientes"})}>Generar / reanudar solo Voz</Button></EditorPanel>;
}
