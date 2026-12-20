import { DEFAULT_SHORT_BUDGET_USD, projectBudgetPolicy } from "@/server/config/project-budget-grants";
import { decimalUsd } from "@/server/domain/money";
import type { Prisma } from "@/generated/prisma/client";
import { usdMicros } from "@/server/domain/money";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
export const SHORT_CAP_USD = DEFAULT_SHORT_BUDGET_USD;
export function assertAccumulatedBudget(committed: bigint, amount: string, limit = SHORT_CAP_USD) {
 if (committed + usdMicros(amount) > usdMicros(limit)) throw new StageFailure("SHORT_BUDGET_EXCEEDED", `El consumo acumulado y reservado superaría el límite de USD ${limit}. Los intentos inciertos siguen reservados.`);
}
export async function projectCommitted(db: Prisma.TransactionClient, projectId: string, simulated: boolean) {
 await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`budget:${projectId}`}, 0))`;
 const operations=await db.jobOperation.findMany({where:{job:{projectId},simulated,state:{not:"rejected"}},include:{job:{select:{id:true}}}});
 const events=await db.costEvent.findMany({where:{projectId,simulated}});
 const keys=new Set(operations.map(o=>`${o.jobId}:${o.key}`));
 let total=operations.reduce((n,o)=>n+usdMicros(o.amountUsd.toFixed(8)),0n);
 total+=events.filter(e=>!keys.has(e.operationKey)).reduce((n,e)=>n+usdMicros(e.amountUsd.toFixed(8)),0n);
 if (!simulated) {
  const legacy=await db.legacyJournal.findMany({where:{projectId,kind:"coste"},select:{data:true}});
  for(const row of legacy){const data=asJsonObject(row.data);if(!data.simulado&&typeof data.usd==="string")total+=usdMicros(data.usd);}
 }
 const project=await db.project.findUniqueOrThrow({where:{id:projectId},select:{config:true}});const config=asJsonObject(project.config);
 const frames=[...Object.values(asJsonObject(config.editorial_scene_frames??{})),...(Array.isArray(config.editorial_historial)?config.editorial_historial:[]),config.fotograma_editorial,config.fotograma_editorial_anterior];const seen=new Set<string>();
 for(const raw of frames){const f=asJsonObject(raw ?? {});if(typeof f.id!=="string"||seen.has(f.id)||Boolean(f.simulado)!==simulated||f.estado==="fallido")continue;seen.add(f.id);const cost=f.real??f.estimado;if(typeof cost==="string")total+=usdMicros(cost);}
 return total;
}


export async function assertProjectBudget(db: Prisma.TransactionClient, projectId: string, amount: string, simulated: boolean) { const project=await db.project.findUniqueOrThrow({where:{id:projectId},select:{id:true,studioId:true,publicId:true,config:true}});if(asJsonObject(project.config).short_rehearsal)throw new StageFailure("REHEARSAL_READ_ONLY","El ensayo no admite generación paga; usa los materiales guardados.");const committed=await projectCommitted(db,projectId,simulated);assertAccumulatedBudget(committed,amount,projectBudgetPolicy(project).limit); }

export async function projectBudgetView(db:Prisma.TransactionClient, projectId:string, simulated:boolean){const committed=await projectCommitted(db,projectId,simulated);const p=await db.project.findUniqueOrThrow({where:{id:projectId},select:{id:true,studioId:true,publicId:true}});const policy=projectBudgetPolicy(p);return {limit:policy.limit,committed:decimalUsd(committed),available:decimalUsd(committed>usdMicros(policy.limit)?0n:usdMicros(policy.limit)-committed),baseline:policy.grant?.baseline??null,additional:policy.grant?.additional??null};}
