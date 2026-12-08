import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { companies, contacts } from "@/db/schema";
import { assertCanChange, canChange, Invalid, newId, type Actor } from "./actor";

export const companyInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  domain: z.string().trim().toLowerCase().max(200).default(""),
  industry: z.string().trim().max(100).default(""),
  employees: z.number().int().min(0).max(10_000_000).nullable().default(null),
  location: z.string().trim().max(200).default(""),
});
export const updateCompanyInput = companyInput.extend({ id: z.string() });
export const idInput = z.object({ id: z.string() });

export async function listCompanies(actor: Actor) {
  const rows = await db
    .select({
      id: companies.id,
      name: companies.name,
      domain: companies.domain,
      industry: companies.industry,
      employees: companies.employees,
      location: companies.location,
      ownerId: companies.ownerId,
      contactCount: sql<number>`(select count(*) from ${contacts} where ${contacts.companyId} = ${companies.id})`,
    })
    .from(companies)
    .where(eq(companies.orgId, actor.orgId))
    .orderBy(asc(sql`lower(${companies.name})`));
  return rows.map((row) => ({ ...row, canChange: canChange(actor, row.ownerId) }));
}

export async function getCompany(actor: Actor, id: string) {
  const [company] = await db
    .select()
    .from(companies)
    .where(and(eq(companies.id, id), eq(companies.orgId, actor.orgId)));
  if (!company) return null;
  return { ...company, canChange: canChange(actor, company.ownerId) };
}

async function owned(actor: Actor, id: string) {
  const company = await getCompany(actor, id);
  if (!company) throw new Invalid("No such company.");
  assertCanChange(actor, company.ownerId, "company");
  return company;
}

export async function createCompany(actor: Actor, input: z.infer<typeof companyInput>) {
  const id = newId();
  await db.insert(companies).values({ id, orgId: actor.orgId, ownerId: actor.id, ...input });
  return { id };
}

export async function updateCompany(actor: Actor, { id, ...input }: z.infer<typeof updateCompanyInput>) {
  await owned(actor, id);
  await db.update(companies).set(input).where(eq(companies.id, id));
  return { id };
}

/** Deletes the company; its contacts stay, without a company. */
export async function deleteCompany(actor: Actor, id: string) {
  await owned(actor, id);
  await db.batch([
    db.update(contacts).set({ companyId: null }).where(eq(contacts.companyId, id)),
    db.delete(companies).where(eq(companies.id, id)),
  ]);
  return { id };
}

export async function companyOptions(actor: Actor) {
  return db
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(eq(companies.orgId, actor.orgId))
    .orderBy(asc(sql`lower(${companies.name})`));
}
