import { z } from "zod";
import { localMedia } from "@/components/studio/api";
export const sceneFramesSchema=z.object({budget:z.object({limit:z.string(),committed:z.string(),available:z.string()}).optional(),timeline:z.string(),duration:z.number(),scenes:z.array(z.object({id:z.string(),block:z.string(),start:z.number(),end:z.number(),action:z.string(),frame:z.object({id:z.string(),estado:z.string(),layout:z.string().optional(),captions:z.boolean().optional(),url:localMedia.nullable(),simulado:z.boolean()}).nullable(),quote:z.object({token:z.string(),amount:z.string()}).nullable()}))});
