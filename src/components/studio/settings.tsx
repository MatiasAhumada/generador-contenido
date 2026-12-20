"use client";

import { useState, type FormEvent } from "react";
import { PlugZap, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, Badge, Spinner } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { IMAGE_QUALITY_OPTIONS, PROVIDER_CHECK_LABELS, STUDIO_PROVIDERS } from "@/constants/settings.constant";
import { useEditorValidation } from "@/hooks/use-editor-validation";
import type { ProviderCheck, ProviderPresence, StudioProvider } from "@/interfaces/settings.interface";
import { credentialFieldsSchema, providerChecksSchema, providerPresenceSchema, qualityFieldsSchema, qualitySavedSchema } from "@/schemas/settings.schema";
import { apiMessage, mutateApi } from "./api";
import { EditorPanel, SaveButton, formText } from "./editor-fields";
import { EditorDisclosure, EditorSelect } from "./editor-controls";
import { StudioPageHeader } from "./page-header";
import { ThemeToggle } from "./theme";
import { useShortSetup } from "@/hooks/use-short-setup";
import { ShortConnections } from "./short-connections";

function ProviderCredential({ provider, name, configured, onUpdate }: { provider: StudioProvider; name: string; configured: boolean; onUpdate: (presence: ProviderPresence) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  const validation = useEditorValidation();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = validation.validate(credentialFieldsSchema, { clave: formText(new FormData(form), "clave") }, form);
    if (!fields) return;
    setPending(true); setError(""); setNotice("");
    try { onUpdate(await mutateApi("PUT", "/api/claves", providerPresenceSchema, { [provider]: fields.clave })); form.reset(); setNotice("Credencial guardada."); }
    catch (failure) { setError(apiMessage(failure)); }
    finally { setPending(false); }
  }
  async function remove() {
    if (pending) return;
    setPending(true); setError(""); setNotice("");
    try { onUpdate(await mutateApi("PUT", "/api/claves", providerPresenceSchema, { [provider]: null })); setConfirm(false); setNotice("Credencial quitada."); }
    catch (failure) { setError(apiMessage(failure)); }
    finally { setPending(false); }
  }
  return <EditorDisclosure title={`Credencial de ${name}`}><form noValidate onSubmit={(event) => void save(event)} onChange={validation.clear}><FieldGroup>
    <Field data-invalid={Boolean(validation.errors.clave)}><FieldLabel htmlFor={`key-${provider}`}>Clave de {name}</FieldLabel><Input id={`key-${provider}`} name="clave" type="password" autoComplete="new-password" maxLength={1000} disabled={pending} aria-invalid={Boolean(validation.errors.clave)} aria-describedby={`key-${provider}-error`} /><FieldError id={`key-${provider}-error`}>{validation.errors.clave}</FieldError></Field>
    {error && !confirm && <Alert>{error}</Alert>}{notice && <Alert tone="success">{notice}</Alert>}
    <div className="flex flex-wrap gap-3"><SaveButton busy={pending}>Guardar clave</SaveButton>{configured && <AlertDialog open={confirm} onOpenChange={(open) => { if (!pending) { setConfirm(open); setError(""); } }}><AlertDialogTrigger asChild><Button type="button" variant="outline" disabled={pending}>Quitar clave</Button></AlertDialogTrigger><AlertDialogContent onEscapeKeyDown={(event) => { if (pending) event.preventDefault(); }}><AlertDialogTitle>¿Quitar la clave de {name}?</AlertDialogTitle><AlertDialogDescription>Para volver a usar este proveedor deberás configurar una credencial.</AlertDialogDescription>{error && <Alert>{error}</Alert>}<div className="flex flex-wrap justify-end gap-3"><AlertDialogCancel asChild><Button type="button" variant="outline" disabled={pending}>Volver</Button></AlertDialogCancel><Button type="button" variant="destructive" disabled={pending} onClick={() => void remove()}>{pending && <Spinner />}Confirmar</Button></div></AlertDialogContent></AlertDialog>}</div>
  </FieldGroup></form></EditorDisclosure>;
}

function CheckResult({ result }: { result?: ProviderCheck }) {
  if (!result) return <p className="text-xs text-muted-foreground">Sin comprobar</p>;
  return <p role="status" className="text-sm">{PROVIDER_CHECK_LABELS[result.estado] ?? "No disponible"}{result.simulado && <span className="text-muted-foreground"> · Comprobación simulada</span>}</p>;
}

export function StudioSettings({ quality, initialProviders, simulated }: { quality: string; initialProviders: ProviderPresence; simulated: boolean }) {
  const connection = useShortSetup();
  const [presence, setPresence] = useState(initialProviders);
  const [saving, setSaving] = useState(false);
  const [qualityError, setQualityError] = useState("");
  const [qualityNotice, setQualityNotice] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [checks, setChecks] = useState<ProviderCheck[]>([]);
  const validation = useEditorValidation();
  async function saveQuality(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = validation.validate(qualityFieldsSchema, { calidad_imagen: formText(new FormData(event.currentTarget), "calidad") }, event.currentTarget);
    if (!fields) return;
    setSaving(true); setQualityError(""); setQualityNotice("");
    try { await mutateApi("PUT", "/api/ajustes", qualitySavedSchema, fields); setQualityNotice("Preferencia de imagen guardada."); }
    catch (failure) { setQualityError(apiMessage(failure)); }
    finally { setSaving(false); }
  }
  async function checkProviders() {
    if (checking) return;
    setChecking(true); setCheckError(""); setChecks([]);
    try { const result = await mutateApi("POST", "/api/claves/probar", providerChecksSchema, { codex: true }); setChecks(result.pruebas); }
    catch (failure) { setCheckError(apiMessage(failure)); }
    finally { setChecking(false); }
  }
  function updatePresence(next: ProviderPresence) { setPresence(next); setChecks([]); }
  return <div className="flex min-w-0 flex-col gap-8">
    <StudioPageHeader title="Ajustes" description="Tu espacio de trabajo, la calidad de las imágenes y los servicios de producción." actions={simulated && <Badge>IA simulada</Badge>} />
    {simulated && <Alert tone="info">Este estudio usa proveedores de IA simulados. Las comprobaciones no se conectan a servicios reales ni requieren sus claves.</Alert>}
    <ShortConnections setup={connection.setup} loading={connection.loading} busy={connection.busy} error={connection.error} act={connection.act} refresh={connection.refresh} />
    <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
      <div className="flex min-w-0 flex-col gap-6">
        <EditorPanel title="Apariencia" description="El tema se conserva al entrar, salir o recargar."><div className="flex flex-wrap items-center justify-between gap-4"><p className="text-sm text-muted-foreground">Elegí cómo se ve tu estudio.</p><ThemeToggle /></div></EditorPanel>
        <EditorPanel title="Imágenes" description="Calidad inicial de los proyectos nuevos. Cada estilo puede conservar sus propios ajustes."><form noValidate onSubmit={(event) => void saveQuality(event)}><FieldGroup className="gap-6">
          <Field data-invalid={Boolean(validation.errors.calidad_imagen)}><FieldLabel htmlFor="image-quality">Calidad inicial</FieldLabel><EditorSelect id="image-quality" name="calidad" defaultValue={quality} options={IMAGE_QUALITY_OPTIONS} disabled={saving} error={validation.errors.calidad_imagen} /><FieldError id="image-quality-error">{validation.errors.calidad_imagen}</FieldError><FieldDescription>Guardar esta preferencia no inicia una generación.</FieldDescription></Field>
          {qualityError && <Alert>{qualityError}</Alert>}{qualityNotice && <Alert tone="success">{qualityNotice}</Alert>}
          <div><SaveButton busy={saving}>Guardar calidad</SaveButton></div>
        </FieldGroup></form></EditorPanel>
      </div>
      <EditorPanel title="Proveedores" description="Revisá la configuración y comprobá el estado de cada servicio.">
        <div className="flex flex-col items-start gap-4"><Button type="button" variant="outline" disabled={checking} onClick={() => void checkProviders()}>{checking ? <Spinner /> : <PlugZap data-icon="inline-start" />}{checking ? "Comprobando…" : "Comprobar proveedores"}</Button>{checking && <p role="status" className="text-sm text-muted-foreground">Consultando el estado de los proveedores…</p>}{checkError && <Alert>{checkError}</Alert>}{checkError && <Button type="button" variant="ghost" onClick={() => void checkProviders()}><RotateCcw data-icon="inline-start" />Reintentar comprobación</Button>}</div>
        <section aria-label="Estado de Codex" className="flex flex-col gap-3 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Codex</h3>{simulated && <Badge>Simulado</Badge>}</div><p className="text-sm text-muted-foreground">Investigación, guion, dirección de escenas y plan musical con tu cuenta de ChatGPT.</p><p className="text-xs leading-relaxed text-muted-foreground">Conectá tu cuenta desde el panel Conexiones del estudio de esta pantalla. El acceso se completa en ChatGPT y se aplican los límites de tu plan.</p><CheckResult result={checks.find((result) => result.proveedor === "codex")} /></section>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-1">{STUDIO_PROVIDERS.map(({ id, name, description }) => <section key={id} aria-label={`Estado de ${name}`} className="flex min-w-0 flex-col gap-4 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{name}</h3><Badge>{presence[id].puesta ? "Configurada" : "Sin configurar"}</Badge></div><p className="text-sm text-muted-foreground">{description}</p><CheckResult result={checks.find((result) => result.proveedor === id)} />{!simulated && <ProviderCredential provider={id} name={name} configured={presence[id].puesta} onUpdate={updatePresence} />}</section>)}</div>
      </EditorPanel>
    </div>
  </div>;
}
