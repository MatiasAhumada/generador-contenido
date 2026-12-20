// Standard accumulated budget approved for all shorts on 2026-12-10.
// Quote, reservations and worker must all use this server policy.
export const DEFAULT_SHORT_BUDGET_USD = "1.50000000";
// Owner authorization Sentinel_9edf814577248191922c32b57581c822, 2026-12-09.
// Fixed snapshot, NOT replenished on retries or derived from editable project config.
export const ASCENSOR_BUDGET_GRANT = Object.freeze({
 projectId:"cmxfbxhnm000ec0v0hwh6oec3",studioId:"cmx5gp2r600005ov07q6bmx6o",
 publicId:"el_ascensor_del_piso_13_comedia_de_misterio_de_30_segundos_vertical_en_espanol_rioplatense_sin_p",
 baseline:"0.98580000",additional:"1.30000000",limit:"2.28580000",
 authorization:"Sentinel_9edf814577248191922c32b57581c822",
});
export function projectBudgetPolicy(project:{id?:string;studioId?:string;publicId?:string}) {
 const g=ASCENSOR_BUDGET_GRANT;
 if(project.id===g.projectId&&project.studioId===g.studioId&&project.publicId===g.publicId)return {limit:g.limit,grant:g};
 return {limit:DEFAULT_SHORT_BUDGET_USD,grant:null};
}
