const searchJobs = async (page, request) => {
  const stop = await beforeNavigation(page);
  if (stop) return stop;
  const search = await readLocalData(request);
  search.keywords = request.keyword;
  const preferences = { search };
  const index = request.pageNumber - 1;
  await navigate(page, buildSearchUrl(preferences, index));
  const onSearch = async () => {
    const status = await siteStatus(page);
    if (status !== 'ok') return status;
    const url = new URL(page.url());
    if (!/^\/jobs\/search(?:-results)?\/?$/.test(url.pathname)) return 'search_redirected';
    return url.searchParams.get('keywords')?.trim().toLowerCase() === request.keyword.toLowerCase() ? 'ok' : 'search_keyword_mismatch';
  };
  let state = await onSearch();
  if (state !== 'ok') return { status: state };
  // On some accounts LinkedIn drops Remote/experience filters on redirect.
  const query = new URL(page.url()).searchParams;
  const intended = new URL(buildSearchUrl(preferences, index)).searchParams;
  const missing = [...intended.keys()].filter((key) => key.startsWith('f_') && intended.get(key) !== query.get(key));
  const filters = missing.length && index === 0 ? await applySearchFilters(page, preferences) : undefined;
  state = await onSearch();
  if (state !== 'ok') return { status: state };
  const pageNumber = Math.floor(Number(new URL(page.url()).searchParams.get('start') || 0) / 25) + 1;
  if (pageNumber !== request.pageNumber) return { status: 'search_page_mismatch', page: pageNumber };
  const jobs = (await collectJobsWhenReady(page, 4))
    .filter((job) => /^[1-9]\d{0,19}$/.test(job.id) && job.url === jobUrl(job.id));
  state = await onSearch();
  if (state !== 'ok') return { status: state };
  const current = new URL(page.url()).searchParams;
  const unconfirmed = [...intended.keys()].filter((key) => key.startsWith('f_') && intended.get(key) !== current.get(key));
  const warnings = filters ? [...new Set([...filters.notFound, ...filters.missingFromBar, ...unconfirmed])] : unconfirmed;
  return { status: jobs.length ? 'ok' : 'no_cards_read', keyword: request.keyword, page: pageNumber, jobs, filterWarnings: warnings };
};
