"use client";
import { useRef,useState } from "react";
import { z } from "zod";
import { apiMessage,idPath,mutateApi } from "@/components/studio/api";
const removed=z.object({apartado:z.string(),papelera:z.string()});
export function useDeleteShort(id:string,active:boolean,onDeleted:(id:string)=>void){
 const [open,setOpen]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const lock=useRef(false);
 function changeOpen(next:boolean){if(!lock.current){setOpen(next);setError("");}}
 async function remove(){if(lock.current||active)return;lock.current=true;setBusy(true);setError("");try{await mutateApi("DELETE",`/api/proyectos/${idPath(id)}`,removed);setOpen(false);onDeleted(id);}catch(e){setError(apiMessage(e));}finally{lock.current=false;setBusy(false);}}
 return {open,busy,error,changeOpen,remove};
}
