import { createServerFn } from "@tanstack/react-start";
import * as companies from "@/server/companies";
import { memberMiddleware } from "./middleware";

export const getCompanies = createServerFn()
  .middleware([memberMiddleware])
  .handler(({ context }) => companies.listCompanies(context.user));

export const getCompany = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => companies.idInput.parse(data))
  .handler(({ data, context }) => companies.getCompany(context.user, data.id));

export const createCompany = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => companies.companyInput.parse(data))
  .handler(({ data, context }) => companies.createCompany(context.user, data));

export const updateCompany = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => companies.updateCompanyInput.parse(data))
  .handler(({ data, context }) => companies.updateCompany(context.user, data));

export const deleteCompany = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => companies.idInput.parse(data))
  .handler(({ data, context }) => companies.deleteCompany(context.user, data.id));
