import { test } from "node:test";
import assert from "node:assert/strict";
import { editorialFrame, editorialQuoteAllowed } from "../../src/server/services/editorial-frame.service";
test("el ensayo editorial exige cotización completa dentro del tope acumulado", () => {
 for(const value of [null, undefined, "NaN", "-1"]) assert.equal(editorialQuoteAllowed(value),false);
 assert.equal(editorialQuoteAllowed("0.018"),true); assert.equal(editorialQuoteAllowed("0.75"),true);assert.equal(editorialQuoteAllowed("1.001"),true);
});
test("el fotograma persiste identidad, procedencia y costo sin atribuir costo real",()=>{
 const frame=editorialFrame.parse({id:"sample",estado:"revision",modelo:"test/model",estimado:"0.018",real:null,simulado:true,checksum:"abc",path:"editorial/abc.webp"});
 assert.equal(frame.real,null);assert.equal(frame.estado,"revision");assert.equal(frame.simulado,true);
});

import { assertAccumulatedBudget } from "../../src/server/repository/project-budget";
import { usdMicros } from "../../src/server/domain/money";
test("presupuesto acumulado acepta exactamente USD 1.50 y rechaza exceso",()=>{
 assert.doesNotThrow(()=>assertAccumulatedBudget(usdMicros("0.75"),"0.75"));
 assert.throws(()=>assertAccumulatedBudget(usdMicros("0.76"),"0.75"));
 assert.doesNotThrow(()=>assertAccumulatedBudget(usdMicros("0.60"),"0.10"));
});

import { assertProjectBudget, projectBudgetView } from "../../src/server/repository/project-budget";
test("operación incierta, evento duplicado y fotograma histórico se contabilizan una vez",async()=>{
 const rows=[{jobId:"job",state:"completed",key:"voice",amountUsd:{toFixed:()=>"0.70"}}];
 const database={ $queryRaw:async()=>[], jobOperation:{aggregate:async()=>({_sum:{amountUsd:null}}),findMany:async()=>rows}, costEvent:{aggregate:async()=>({_sum:{amountUsd:null}}),findMany:async()=>[{operationKey:"job:voice",amountUsd:{toFixed:()=>"0.70"}}]}, legacyJournal:{findMany:async()=>[]},project:{findMany:async()=>[],findUniqueOrThrow:async()=>({steps:[],config:{fotograma_editorial:{id:"frame",estado:"incierto",simulado:false,estimado:"0.10"},editorial_historial:[{id:"frame",estado:"incierto",simulado:false,estimado:"0.10"}]}})}};
 const db=database as unknown as Parameters<typeof assertProjectBudget>[0];
 const view=await projectBudgetView(db,"project",false);
 assert.equal(view.committed,"0.80000000");
 assert.equal(view.reserved,"0.10000000");
 await assert.rejects(assertProjectBudget(db,"project","0.70",false),{code:"PROVIDER_UNCERTAIN"});
 await assert.rejects(assertProjectBudget(db,"project","0.71",false));
});

import { assertFrameReplaceable } from "../../src/server/services/editorial-frame.service";
test("no abandona un envio reciente ni un resguardo recuperable",()=>{
 const f=editorialFrame.parse({id:"old",estado:"enviando",modelo:"fixture",estimado:"0.018",real:null,simulado:true,inicio:1000});
 assert.throws(()=>assertFrameReplaceable(f,2000));
 assert.doesNotThrow(()=>assertFrameReplaceable({...f,inicio:undefined},400000));
 assert.throws(()=>assertFrameReplaceable({...f,estado:"incierto",raw:"digest"},400000));
});
