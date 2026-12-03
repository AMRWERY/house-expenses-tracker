// Replace one month's category budgets: body { y, m, budgets: [{ cat, amount }] }.
export default defineEventHandler(async (event) => {
  const scope = await requireScope(event, 'admin')
  const input = parseMonthBudgetsInput(await readBody(event))
  return setMonthBudgets(scope, input)
})
