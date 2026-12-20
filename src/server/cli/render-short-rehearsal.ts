import "dotenv/config";
import { renderShortRehearsal } from "@/server/pipeline/rehearsal-render";
import { failRehearsalExport } from "@/server/services/rehearsal-export.service";
import { getPrisma } from "@/lib/prisma";
const [studio,pid,token]=process.argv.slice(2);
try{if(!studio||!pid||!token)throw new Error("Falta la exportación solicitada por la app.");await renderShortRehearsal(studio,pid,token);}catch(error){await failRehearsalExport(studio,pid,token);console.error(error instanceof Error?error.message:"Error de exportación local");process.exitCode=1;}finally{await getPrisma().$disconnect();}
