// What is set aside for each category in each month the household planned.
export default defineEventHandler(async (event) => {
  const scope = await requireScope(event, 'viewer')
  return listMonthBudgets(scope)
})
