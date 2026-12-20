"use client";
import { useDeleteShort } from "@/hooks/use-delete-short";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Spinner } from "@/components/ui/feedback";
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel } from "@/components/ui/alert-dialog";
import type { ShortSummary } from "@/interfaces/short.interface";
import { isActive } from "@/hooks/use-job";
export function DeleteShort({short,onDeleted}:{short:ShortSummary;onDeleted:(id:string)=>void}){
 const active=isActive(short.trabajo??undefined);const {open,busy,error,changeOpen,remove}=useDeleteShort(short.id,active,onDeleted);
 return <AlertDialog open={open} onOpenChange={changeOpen}><AlertDialogTrigger asChild><Button type="button" variant="ghost" size="sm" className="min-h-11 w-full whitespace-normal text-destructive" disabled={active} aria-label={`Eliminar short ${short.nombre}`} title={active?"No se puede eliminar mientras genera":"Enviar a papelera"}><Trash2/>Eliminar short</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogTitle>¿Eliminar este short?</AlertDialogTitle><AlertDialogDescription><span className="font-semibold text-foreground">{short.nombre}</span><br/>Se quitará de tu colección y podrás recuperarlo desde Papelera. Se conservan sus archivos e historial de costos. Esto no elimina copias descargadas ni publicaciones externas.</AlertDialogDescription>{error&&<Alert>{error}</Alert>}<div className="flex flex-wrap justify-end gap-3"><AlertDialogCancel asChild><Button variant="outline" disabled={busy}>Cancelar</Button></AlertDialogCancel><Button variant="destructive" disabled={busy||active} onClick={()=>void remove()}>{busy?<><Spinner/>Eliminando…</>:"Eliminar short"}</Button></div></AlertDialogContent></AlertDialog>;
}
