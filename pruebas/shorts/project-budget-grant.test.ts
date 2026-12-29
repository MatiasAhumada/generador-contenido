import { test } from "node:test";
import assert from "node:assert/strict";
import { ASCENSOR_BUDGET_GRANT as grant,projectBudgetPolicy,DEFAULT_SHORT_BUDGET_USD } from "@/server/config/project-budget-grants";
import { assertProjectBudget,projectBudgetView } from "@/server/repository/project-budget";
import { quoteTotals } from "@/server/services/editorial-total-quote.service";
const identity={id:grant.projectId,studioId:grant.studioId,publicId:grant.publicId};
test("la autorización exige ID, estudio y slug exactos; nunca se aplica a otra tarjeta",()=>{
 assert.equal(projectBudgetPolicy(identity).limit,"2.28580000");
 for(const row of [{...identity,id:"other"},{...identity,studioId:"other"},{...identity,publicId:"copy"},{}])assert.equal(projectBudgetPolicy(row).limit,"1.50000000");
 const forged={...identity,id:"other",config:{budget:999}};assert.equal(projectBudgetPolicy(forged).grant,null);
});
test("reserva incierta y costo no se duplican; el extra fijo no se repone al reintentar",async()=>{
 const operations=[{jobId:"clips",key:"editorial:old",amountUsd:{toFixed:()=>"0.96"},state:"uncertain"},{jobId:"voice",key:"voice",amountUsd:{toFixed:()=>"0.0078"},state:"completed"}];
 const frame={id:"image",estado:"revision",estimado:"0.018",real:null,simulado:false};let locks=0;
 const db={$queryRaw:async()=>{locks++;},jobOperation:{aggregate:async()=>({_sum:{amountUsd:null}}),findMany:async()=>operations},costEvent:{aggregate:async()=>({_sum:{amountUsd:null}}),findMany:async()=>[{operationKey:"clips:editorial:old",amountUsd:{toFixed:()=>"0.96"}}]},legacyJournal:{findMany:async()=>[]},project:{findMany:async()=>[],findUniqueOrThrow:async()=>({steps:[],...identity,config:{fotograma_editorial:frame,editorial_historial:[frame]}})}} as unknown as Parameters<typeof assertProjectBudget>[0];
 const before=await projectBudgetView(db,identity.id,false);assert.equal(before.committed,"0.98580000");assert.equal(before.available,"1.30000000");
 await assert.rejects(assertProjectBudget(db,identity.id,"1.30000000",false),{code:"PROVIDER_UNCERTAIN"});
 operations[0].state="completed";
 await assertProjectBudget(db,identity.id,"1.30000000",false);
 await assert.rejects(assertProjectBudget(db,identity.id,"1.30000001",false),{code:"SHORT_BUDGET_EXCEEDED"});
 operations.push({jobId:"new",key:"uncertain",amountUsd:{toFixed:()=>"0.80"},state:"uncertain"});
 const after=await projectBudgetView(db,identity.id,false);assert.equal(after.limit,grant.limit);assert.equal(after.available,"0.50000000");
 await assert.rejects(assertProjectBudget(db,identity.id,"0.50000000",false),{code:"PROVIDER_UNCERTAIN"});await assert.rejects(assertProjectBudget(db,identity.id,"0.50000001",false));assert.ok(locks>=5);
});
test("cotización de siete imágenes con continuidad y siete clips: total verificable o bloqueo",()=>{
 const images=Array.from({length:7},(_,i)=>({refs:i?1:0,pending:true}));
 const charged=quoteTotals(images,7,"0.018","0.018","0.16","1.30",500);
 assert.equal(charged.feesUsd,"0.06230000");
 assert.equal(charged.totalUsd,"1.30830000");
 assert.equal(charged.fits,false);
 const quote=quoteTotals(images,7,"0.018","0.018","0.16","1.30");assert.equal(quote.imagesUsd,"0.12600000");assert.equal(quote.clipsUsd,"1.12000000");assert.equal(quote.totalUsd,"1.24600000");assert.equal(quote.fits,true);
 assert.equal(quoteTotals(images,7,"0.018","0.018","0.168","1.30").fits,false);
 assert.equal(quoteTotals(images,7,"0.018",null,"0.16","1.30").totalUsd,null);
 assert.equal(quoteTotals(images,7,"0.018","0.018","0.16","1.00").fits,false);
});

test("tope general único de 1.50: existentes, reservas previas y exceso acumulado",async()=>{
 assert.equal(DEFAULT_SHORT_BUDGET_USD,"1.50000000");const {SHORT_CAP_USD,assertAccumulatedBudget}=await import("@/server/repository/project-budget");const {OPENROUTER_SHORT_CAP}=await import("@/server/repository/hybrid.repository");assert.equal(SHORT_CAP_USD,DEFAULT_SHORT_BUDGET_USD);assert.equal(OPENROUTER_SHORT_CAP,DEFAULT_SHORT_BUDGET_USD);
 const db={$queryRaw:async()=>[],jobOperation:{aggregate:async()=>({_sum:{amountUsd:null}}),findMany:async()=>[{jobId:"voice",key:"saved",amountUsd:{toFixed:()=>"0.00724000"},state:"completed"}]},costEvent:{aggregate:async()=>({_sum:{amountUsd:null}}),findMany:async()=>[]},legacyJournal:{findMany:async()=>[]},project:{findMany:async()=>[],findUniqueOrThrow:async()=>({steps:[],id:"old-standard",studioId:"studio",publicId:"qr",config:{}})}} as unknown as Parameters<typeof assertProjectBudget>[0];
 const view=await projectBudgetView(db,"old-standard",false);assert.equal(view.limit,"1.50000000");assert.equal(view.committed,"0.00724000");assert.equal(view.available,"1.49276000");await assertProjectBudget(db,"old-standard","1.24600000",false);await assertProjectBudget(db,"old-standard","1.49276000",false);await assert.rejects(assertProjectBudget(db,"old-standard","1.49276001",false),{code:"SHORT_BUDGET_EXCEEDED"});assert.doesNotThrow(()=>assertAccumulatedBudget(0n,"1.50"));assert.throws(()=>assertAccumulatedBudget(0n,"1.50000001"));assert.throws(()=>assertAccumulatedBudget(0n,"1.01","1.00"));assert.equal(projectBudgetPolicy(identity).limit,grant.limit);
});
