import { z } from "zod";
import recipeCatalog from "@/constants/recipe-catalog.json";
import type { Recipe } from "@/generated/prisma/client";
import { asJsonObject } from "@/server/domain/json";
import { presetIdSchema, projectNameSchema } from "@/server/domain/project-input";
import { notFound } from "@/server/http/route";
import { deleteRecipe, listRecipes, upsertRecipe } from "@/server/repository/recipe.repository";

const recipeSchema = z.object({
  id: presetIdSchema.optional(),
  pestana: z.enum(["origen", "guion", "voz", "video", "render"]),
  nombre: projectNameSchema,
  nota: z.string().max(2000).optional().default(""),
  tareas: z.record(z.string(), z.boolean()).optional().default({}),
  ajustes: z.record(z.string(), z.object({ modelo: z.string().max(100).optional().default(""), esfuerzo: z.string().max(50).optional().default("") })).optional().default({}),
  por_defecto: z.boolean().optional().default(false),
});

function view(recipe: Recipe) {
  return { ...asJsonObject(recipe.data), id: recipe.publicId, pestana: recipe.tab, nombre: recipe.name };
}

export async function recipes(studioId: string) {
  const rows = await listRecipes(studioId);
  return {
    ...recipeCatalog, recetas: rows.map(view),
    por_defecto: Object.fromEntries(rows.filter((row) => row.primary).map((row) => [row.tab, row.publicId])),
  };
}

export async function saveRecipe(studioId: string, raw: unknown) {
  const recipe = recipeSchema.parse(raw);
  const tab = recipeCatalog.pestanas.find((item) => item.id === recipe.pestana);
  if (!tab) notFound();
  const tasks = new Set(tab.tareas.map((task) => task.id));
  z.array(z.string().refine((task) => tasks.has(task))).parse(Object.keys(recipe.tareas));
  const data = {
    nota: recipe.nota, ajustes: recipe.ajustes,
    tareas: Object.fromEntries(tab.tareas.map((task) => [task.id, !task.opcional || (recipe.tareas[task.id] ?? task.de_fabrica)])),
  };
  return view(await upsertRecipe(studioId, { id: recipe.id, tab: recipe.pestana, name: recipe.nombre, primary: recipe.por_defecto, data }));
}

export async function removeRecipe(studioId: string, publicId: string) {
  if (!await deleteRecipe(studioId, publicId)) notFound();
  return { borrada: publicId };
}
