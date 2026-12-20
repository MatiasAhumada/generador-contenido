import { productionProposal } from "@/schemas/production-plan.schema";
import { fixtureProposal } from "@/server/pipeline/automatic-short";
import assert from "node:assert/strict";
import { test } from "node:test";
import {mkdtemp,rm} from "node:fs/promises";import {join} from "node:path";import {tmpdir} from "node:os";
import {automaticShortResponse,automaticShortProviderResponse,automaticShortResponseInput} from "@/schemas/automatic-short.schema";
import {shortPlanResponseSchema} from "@/schemas/short.schema";
import {fixtureAutomaticStory,makeAutomaticScript} from "@/server/pipeline/automatic-short";
import {normalizeAutomaticDirection} from "@/server/pipeline/automatic-direction";
import {jobDiagnostic} from "@/server/errors/job-diagnostic";
import type {StageContext} from "@/server/pipeline/context";
const story=()=>fixtureAutomaticStory("Un cliente intenta pagar con QR en un kiosco ficticio");
test("reproduce el rechazo raíz del contrato antiguo y admite únicamente metadata vocal declarada",()=>{
 const payload={...story(),voz_principal:{genero:"varon" as const}};
 const legacy=automaticShortResponse.omit({voz_principal:true}).safeParse(payload);assert.equal(legacy.success,false);if(legacy.success)throw Error("Expected old failure");assert.deepEqual(legacy.error.issues.map(i=>({code:i.code,path:i.path,...(i.code==="unrecognized_keys"?{keys:i.keys}:{})})),[{code:"unrecognized_keys",path:[],keys:["voz_principal"]}]);
 assert.equal(automaticShortProviderResponse.safeParse(payload).success,true);assert.deepEqual(normalizeAutomaticDirection(payload).response,payload);
 const normalized=structuredClone(payload);normalized.direccion.escenas[0].direccion.camara.intensidad=.1;const result=normalizeAutomaticDirection(normalized);assert.deepEqual(result.response.voz_principal,payload.voz_principal);assert.equal(result.response.direccion.escenas[0].direccion.camara.intensidad,0);
 for(const schema of [automaticShortResponse,automaticShortResponseInput]){assert.equal(schema.safeParse({...payload,arbitrario:true}).success,false);assert.equal(schema.safeParse({...payload,voz_principal:{genero:"varon",arbitrario:true}}).success,false);assert.equal(schema.safeParse({...payload,voz_principal:{genero:"invalido"}}).success,false);}
 assert.deepEqual(normalizeAutomaticDirection(story()).response,story());assert.equal(normalizeAutomaticDirection({...story(),voz_principal:null}).response.voz_principal,null);
 const invalid=structuredClone(payload);invalid.direccion.escenas[0].elenco[0].personaje="P999";assert.throws(()=>normalizeAutomaticDirection(invalid),/CHARACTER_NOT_DEFINED/);
});
test("el JSON Schema del proveedor exige las mismas claves, incluida metadata nullable",()=>{const schema=shortPlanResponseSchema(automaticShortProviderResponse);function check(value:unknown){if(!value||typeof value!=="object")return;const node=value as {properties?:Record<string,unknown>;required?:string[]};if(node.properties)assert.deepEqual([...(node.required??[])].sort(),Object.keys(node.properties).sort());for(const child of Object.values(value))check(child);}check(schema);assert.equal(automaticShortProviderResponse.safeParse(story()).success,false);});
test("paso Guion real con director controlado conserva historia y metadata sin llamar proveedores",async()=>{
 const old=process.env.STUDIO_MEDIA_ROOT;const root=await mkdtemp(join(tmpdir(),"delta-qr-contract-"));process.env.STUDIO_MEDIA_ROOT=root;let calls=0;
 try{const payload={...story(),voz_principal:{genero:"varon" as const}};const context={claim:{studioId:"fixture"},payload:{providerMode:"live",adjustment:{model:"gpt-6-sol",effort:"medium"}},project:{config:{shorts:{duration:30}},steps:[{key:"ingesta",params:{texto:"Una ficción en el kiosco con un QR"}}]},signal:new AbortController().signal} as unknown as StageContext;
 const result=await makeAutomaticScript(context,async(_studio,_choice,_prompt,_signal,_research,schema)=>{calls++;assert.deepEqual(schema,shortPlanResponseSchema(productionProposal));return fixtureProposal(payload);});assert.equal(calls,1);assert.deepEqual(result.outputs.short_plan,payload.guion);assert.deepEqual(result.outputs.voz_principal,payload.voz_principal);assert.deepEqual(result.outputs.direccion_automatica,payload.direccion);assert.equal(result.files.length,2);
 }finally{if(old===undefined)delete process.env.STUDIO_MEDIA_ROOT;else process.env.STUDIO_MEDIA_ROOT=old;assert.ok(root.startsWith(join(tmpdir(),"delta-qr-contract-")));await rm(root,{recursive:true,force:true});}
});
test("diagnóstico guarda claves conocidas pero oculta nombres arbitrarios",()=>{const failure=automaticShortResponse.omit({voz_principal:true}).safeParse({...story(),voz_principal:null,"secret-token-example":true});assert.equal(failure.success,false);if(failure.success)return;const diagnostic=JSON.stringify(jobDiagnostic(failure.error,"00000000-0000-4000-8000-000000000000","guion","run"));assert.ok(diagnostic.includes('"keys":["voz_principal","field"]'));assert.ok(!diagnostic.includes("secret-token-example"));});
