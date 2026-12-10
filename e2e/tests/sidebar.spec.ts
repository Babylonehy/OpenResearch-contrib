import { composer, expect, send, test } from '../src/test.ts'

test('color tags persist and filter chats in Inbox, Done and Projects', async ({ page, project, orx, context }) => {
  await page.addInitScript(() => localStorage.setItem('sidebar-grouping', 'inbox'))
  const headers = { origin: orx.url }
  const created: string[] = []
  for (const title of ['Tagged research', 'Other research']) {
    const response = await page.request.post(`${orx.url}/api/chat/sessions`, { headers, data: { projectId: project.id } })
    expect(response.ok()).toBeTruthy()
    const { session } = await response.json()
    expect((await page.request.patch(`${orx.url}/api/chat/sessions/${session.id}`, { headers, data: { title } })).ok()).toBeTruthy()
    created.push(session.id)
  }
  await project.open(page)
  const sidebar = page.getByRole('complementary')
  const tagged = sidebar.getByRole('button', { name: /^Tagged research/ })
  const other = sidebar.getByRole('button', { name: /^Other research/ })
  const filter = page.getByRole('dialog', { name: 'Filter by tags', exact: true })

  await test.step('a chat can have several tags, visible in another window', async () => {
    const second = await context.newPage()
    await second.goto(page.url())
    await tagged.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Tags', exact: true }).hover()
    await page.getByRole('menuitemcheckbox', { name: 'Red', exact: true }).click()
    await expect(page.getByRole('menuitemcheckbox', { name: 'Red', exact: true })).toBeChecked()
    await page.getByRole('menuitemcheckbox', { name: 'Blue', exact: true }).click()
    await expect(page.getByRole('menuitemcheckbox', { name: 'Blue', exact: true })).toBeChecked()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(tagged.getByRole('img', { name: 'Red', exact: true })).toBeVisible()
    await expect(tagged.getByRole('img', { name: 'Blue', exact: true })).toBeVisible()
    await expect(second.getByRole('complementary').getByRole('button', { name: /^Tagged research/ }).getByRole('img', { name: 'Red', exact: true })).toBeVisible()
    await second.close()
  })

  await test.step('showing and hiding selected tags is reversible and survives reload', async () => {
    await sidebar.getByRole('button', { name: 'Filter by tags', exact: true }).click()
    await filter.getByRole('button', { name: 'Red', exact: true }).click()
    await filter.press('Escape')
    await expect(tagged).toBeVisible()
    await expect(other).toBeHidden()
    await page.reload()
    await expect(tagged).toBeVisible()
    await expect(other).toBeHidden()
    await sidebar.getByRole('button', { name: 'Filter by tags', exact: true }).click()
    await filter.getByRole('button', { name: 'Hide', exact: true }).click()
    await filter.press('Escape')
    await expect(tagged).toBeHidden()
    await expect(other).toBeVisible()
    await sidebar.getByRole('button', { name: 'Show all chats', exact: true }).click()
    await expect(tagged).toBeVisible()
  })

  await test.step('empty results offer a way back and selected colors match any tag', async () => {
    await sidebar.getByRole('button', { name: 'Filter by tags', exact: true }).click()
    await filter.getByRole('button', { name: 'Green', exact: true }).click()
    await expect(sidebar.getByText('No chats match these tags.', { exact: true })).toBeVisible()
    await filter.getByRole('button', { name: 'Red', exact: true }).click()
    await filter.press('Escape')
    await expect(tagged).toBeVisible()
    await expect(other).toBeHidden()
    await sidebar.getByRole('button', { name: 'Show all chats', exact: true }).click()
  })

  await test.step('the tags survive a server restart and work in Done and Projects', async () => {
    await orx.restart()
    await project.open(page)
    await expect(tagged.getByRole('img', { name: 'Blue', exact: true })).toBeVisible()
    await tagged.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Mark as done', exact: true }).click()
    await sidebar.getByRole('button', { name: /^Done/ }).click()
    await expect(tagged.getByRole('img', { name: 'Red', exact: true })).toBeVisible()
    await tagged.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Restore', exact: true }).click()
    await sidebar.getByRole('button', { name: 'Customize view', exact: true }).click()
    await sidebar.getByRole('button', { name: 'Projects', exact: true }).click()
    await sidebar.getByRole('button', { name: 'Filter by tags', exact: true }).click()
    await filter.getByRole('button', { name: 'Blue', exact: true }).click()
    await filter.press('Escape')
    await expect(tagged).toBeVisible()
    await expect(other).toBeHidden()
    await sidebar.getByRole('button', { name: 'Show all chats', exact: true }).click()
    await tagged.click()
    await page.getByRole('button', { name: 'Tags', exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Blue', exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Red', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(tagged.getByRole('img', { name: 'Red', exact: true })).toHaveCount(0)
    const saved = await page.request.get(`${orx.url}/api/chat/sessions/${created[0]}`)
    expect((await saved.json()).session.tags).toEqual([])
  })
})

test('tag filtering includes older chats beyond the first sidebar page and rejects unknown tags', async ({ page, project, orx }) => {
  await page.addInitScript(() => localStorage.setItem('sidebar-grouping', 'inbox'))
  const headers = { origin: orx.url }
  let oldest = ''
  for (let index = 0; index < 52; index += 1) {
    const response = await page.request.post(`${orx.url}/api/chat/sessions`, { headers, data: { projectId: project.id } })
    expect(response.ok()).toBeTruthy()
    const { session } = await response.json()
    if (index === 0) {
      oldest = session.id
      expect((await page.request.patch(`${orx.url}/api/chat/sessions/${oldest}`, { headers, data: { title: 'Older tagged chat' } })).ok()).toBeTruthy()
    }
  }
  const route = `${orx.url}/api/chat/sessions/${oldest}`
  expect((await page.request.patch(route, { headers, data: { tags: ['purple'] } })).ok()).toBeTruthy()
  const unknown = await page.request.patch(route, { headers, data: { tags: ['ultraviolet'] } })
  expect(unknown.status()).toBe(400)
  expect((await unknown.json()).error).toContain("Unknown chat tag 'ultraviolet'")
  const badFilter = await page.request.get(`${orx.url}/api/chat/sessions?scope=sidebar&tags=ultraviolet`)
  expect(badFilter.status()).toBe(400)
  const filtered = await page.request.get(`${orx.url}/api/chat/sessions?scope=sidebar&tags=purple`)
  const result = await filtered.json()
  expect(result.sessions.map((session: { id: string }) => session.id)).toEqual([oldest])
  expect(result.total).toBe(1)
  expect(result.totals.active).toBe(1)
  await project.open(page)
  const sidebar = page.getByRole('complementary')
  await sidebar.getByRole('button', { name: 'Filter by tags', exact: true }).click()
  const filter = page.getByRole('dialog', { name: 'Filter by tags', exact: true })
  await filter.getByRole('button', { name: 'Purple', exact: true }).click()
  await filter.press('Escape')
  await expect(sidebar.getByRole('button', { name: /^Older tagged chat/ })).toBeVisible()
})

test('the sidebar filters its chats to one project', async ({ page, project, agent, orx }) => {
  const otherName = `loader-${test.info().testId.slice(-8)}-${test.info().repeatEachIndex}`
  const other = await orx.createProject(otherName)
  agent.script('Tune the learning rate.', [{ say: 'Tuning the learning rate.' }])
  agent.script('Profile the data loader.', [{ say: 'Profiling the loader.' }])
  await page.addInitScript(() => localStorage.setItem('sidebar-grouping', 'inbox'))

  const sidebar = page.getByRole('complementary')
  const tune = sidebar.getByRole('button', { name: /^Tune the learning rate\./ })
  const profile = sidebar.getByRole('button', { name: /^Profile the data loader\./ })
  const filter = page.getByRole('dialog', { name: 'Filter by project' })

  await project.open(page)
  await send(page, 'Tune the learning rate.')
  await expect(page.getByText('Tuning the learning rate.', { exact: true })).toBeVisible()
  await other.open(page)
  await send(page, 'Profile the data loader.')
  await expect(page.getByText('Profiling the loader.', { exact: true })).toBeVisible()
  await expect(tune).toBeVisible()
  await expect(profile).toBeVisible()

  await test.step('choosing a project hides every other project\'s chats', async () => {
    await sidebar.getByRole('button', { name: 'Filter by project' }).click()
    await filter.getByRole('textbox', { name: 'Search projects…' }).fill(otherName)
    await filter.getByRole('textbox', { name: 'Search projects…' }).press('Enter')
    await expect(filter).toBeHidden()
    await expect(sidebar.getByRole('button', { name: new RegExp(`^Filtered to ⁨${otherName}⁩$`) })).toBeVisible()
    await expect(profile).toBeVisible()
    await expect(tune).toBeHidden()
  })

  await test.step('the filter holds across a reload, and New Chat starts in its project', async () => {
    await project.open(page)
    await expect(profile).toBeVisible()
    await expect(tune).toBeHidden()
    await sidebar.getByRole('button', { name: 'New Chat' }).click()
    await expect(page.getByRole('button', { name: new RegExp(`^${otherName}`), expanded: false })).toBeVisible()
    await expect(composer(page)).toBeFocused()
  })

  await test.step('grouped by project, only the chosen project shows', async () => {
    await sidebar.getByRole('button', { name: 'Customize view' }).click()
    await sidebar.getByRole('button', { name: 'Projects', exact: true }).click()
    await expect(profile).toBeVisible()
    await expect(tune).toBeHidden()
  })

  await test.step('All projects brings the other chats back', async () => {
    await sidebar.getByRole('button', { name: /^Filtered to / }).click()
    await filter.getByRole('button', { name: 'All projects' }).click()
    await expect(sidebar.getByRole('button', { name: 'Filter by project' })).toBeVisible()
    await expect(tune).toBeVisible()
    await expect(profile).toBeVisible()
  })
})
