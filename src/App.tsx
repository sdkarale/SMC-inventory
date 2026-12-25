import { useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Boxes, ChevronDown, ChevronRight,
  CircleHelp, Clock3, Command, LayoutDashboard, LogOut, MoreHorizontal, Package,
  Plus, Search, Settings, ShieldCheck, Store as StoreIcon, TrendingDown, Warehouse,
} from 'lucide-react'
import {
  type Activity, type InventoryState,
  type Product as InventoryProduct, type Role, type Store as InventoryStore, type TransactionType,
} from './lib/inventory'
import { receiveGodownStock, recordStockOut, supabase, transferBetweenStores, transferFromGodown } from './lib/supabase'

type UiProduct = InventoryProduct & { category: string }
type UserProfile = { user_id: string; role: Role; store_id: string | null; display_name: string }
const emptyInventory: InventoryState = { godown: {}, stores: {}, activity: [] }

type Section = 'Home' | 'Stock' | 'Stores' | 'Stock Out' | 'More'
type Modal = 'stockout' | 'transfer' | 'godown' | 'stockin' | 'new-store' | 'new-product' | null

function transactionLabel(type: TransactionType) {
  return ({ INITIAL_STOCK: 'Initial stock', STOCK_IN: 'Stock received', GODOWN_TO_STORE: 'Godown transfer', STORE_TO_STORE: 'Store transfer', STOCK_OUT: 'Stock out', STOCK_ADJUSTMENT: 'Adjustment', STOCK_RETURN: 'Stock return' })[type]
}

function BrandLogo({ footer = false }: { footer?: boolean }) {
  const [failed, setFailed] = useState(false)
  return <a className={`market-brand ${footer ? 'footer-brand' : ''}`} href="#home" aria-label="Special Mahableshwar Chana home">
    {!failed ? <img className="market-logo-image" src={`${import.meta.env.BASE_URL}images/logo.png`} alt="Special Mahableshwar Chana — Chana, Peanuts, Namkeen" onError={() => setFailed(true)} /> : <><span className="market-brand-seal"><span>SM</span><i>✳</i></span><span><b>special</b><strong>mahableshwar<br />chana</strong></span></>}
  </a>
}

function App() {
  const [view, setView] = useState<'landing' | 'login' | 'recover' | 'reset'>('landing')
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authNotice, setAuthNotice] = useState('')

  useEffect(() => {
    const handleAuthHash = (isHashChange = false) => {
      const hash = new URLSearchParams(window.location.hash.slice(1))
      const authError = hash.get('error_code')
      if (authError === 'otp_expired' || hash.get('error') === 'access_denied') {
        setView('login')
        setAuthNotice('That password reset link has expired or was already used. Request a fresh link below and open the newest email once.')
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
      } else if (hash.get('type') === 'recovery') {
        setView('reset')
        if (isHashChange) window.location.reload()
      }
    }
    handleAuthHash()
    const onHashChange = () => handleAuthHash(true)
    window.addEventListener('hashchange', onHashChange)
    if (!supabase) {
      setAuthLoading(false)
      return () => window.removeEventListener('hashchange', onHashChange)
    }
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session)
        setAuthLoading(false)
      }
    }).catch(() => { if (active) setAuthLoading(false) })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      if (event === 'PASSWORD_RECOVERY') setView('reset')
    })
    return () => { active = false; subscription.unsubscribe(); window.removeEventListener('hashchange', onHashChange) }
  }, [])

  if (authLoading) return <div className="auth-loading"><span className="auth-spinner" /> Checking your session…</div>
  if (view === 'reset') return <PasswordResetPage onDone={() => { setSession(null); setView('login'); setAuthNotice('Password updated. Sign in with your new password.') }} onCancel={async () => { await supabase?.auth.signOut(); setSession(null); setView('login'); setAuthNotice('') }} />
  if (session) return <InventoryWorkspace key={session.user.id} session={session} onSignOut={async () => { await supabase?.auth.signOut(); setSession(null); setView('landing') }} />
  if (view === 'landing') return <LandingPage onOpenInventory={() => setView('login')} />
  if (view === 'recover') return <PasswordRecoveryPage onBack={() => setView('login')} />
  return <LoginPage onBack={() => { setView('landing'); setAuthNotice('') }} onRecover={() => { setAuthNotice(''); setView('recover') }} onSignedIn={setSession} notice={authNotice} />
}

function LoginPage({ onBack, onRecover, onSignedIn, notice }: { onBack: () => void; onRecover: () => void; onSignedIn: (session: Session) => void; notice: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(notice)
  const [submitting, setSubmitting] = useState(false)

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) { setError('Supabase is not configured. Add the project URL and publishable key to .env, then restart the app.'); return }
    setSubmitting(true)
    setError('')
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (signInError) {
        setError(signInError.message === 'Invalid login credentials'
          ? 'Email or password is incorrect. Sign in with the exact email for a user in Supabase Authentication (not the profile name “SMC Admin”). If you only added a profiles row, create the Auth user first or reset its password in Supabase.'
          : signInError.message)
        return
      }
      if (data.session) onSignedIn(data.session)
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : 'Unable to reach Supabase. Check your connection and try again.')
    } finally { setSubmitting(false) }
  }

  return <main className="login-page"><button className="login-back" onClick={onBack}>← Back to SMC</button><section className="login-card"><div className="login-brand"><span className="market-brand-seal"><span>SM</span><i>✳</i></span><span><b>special</b><strong>mahableshwar<br />chana</strong></span></div><span className="market-kicker"><i /> INVENTORY PORTAL</span><h1>Good to have<br />you <em>back.</em></h1><p>Sign in with your team account to manage store stock and daily movements.</p><form onSubmit={signIn}><label>Email address<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@yourbusiness.com" /></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /></label>{error && <div className="login-error" role="alert">{error}</div>}<button className="market-button" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in to inventory'} <span>↗</span></button></form><button className="forgot-password" onClick={onRecover}>Forgot your password?</button><small className="login-footnote">Access is assigned by your administrator.</small></section><div className="login-landscape"><div className="place-sun"/><div className="place-hill hill-back"/><div className="place-hill hill-mid"/><div className="place-hill hill-front"/><span>MAHABALESHWAR · OUR HAPPY PLACE</span></div></main>
}

function PasswordRecoveryPage({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function sendRecovery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) { setError('Supabase is not configured. Add the project URL and publishable key to .env.'); return }
    setSubmitting(true)
    setError('')
    try {
      const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}` })
      if (recoveryError) { setError(recoveryError.message); return }
      setSent(true)
    } catch (recoveryError) {
      setError(recoveryError instanceof Error ? recoveryError.message : 'Unable to send a recovery email. Try again.')
    } finally { setSubmitting(false) }
  }

  return <AuthPageShell onBack={onBack} kicker="PASSWORD RECOVERY" title={sent ? <>Check your<br /><em>inbox.</em></> : <>A fresh start,<br /><em>coming up.</em></>} description={sent ? 'If that email belongs to an SMC account, Supabase has sent a password reset link. Open the newest message once to choose a new password.' : 'Enter the email address on your SMC team account and we’ll send you a secure, one-time reset link.'}>
    {sent ? <div className="recovery-confirmation"><span>✳</span><b>Reset email requested</b><small>Check your inbox and spam folder. The link can only be used once.</small><button className="market-button" onClick={onBack}>Back to sign in <span>↗</span></button></div> : <><form onSubmit={sendRecovery}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@yourbusiness.com" /></label>{error && <div className="login-error" role="alert">{error}</div>}<button className="market-button" type="submit" disabled={submitting}>{submitting ? 'Sending link…' : 'Send reset link'} <span>↗</span></button></form><small className="recovery-redirect-hint">For local testing, allow <b>localhost:5173</b> and <b>127.0.0.1:5173</b> in Supabase Auth → URL Configuration.</small></>}
  </AuthPageShell>
}

function PasswordResetPage({ onDone, onCancel }: { onDone: () => void; onCancel: () => void | Promise<void> }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function updatePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) { setError('Supabase is not configured.'); return }
    if (password.length < 8) { setError('Choose a password with at least 8 characters.'); return }
    if (password !== confirmPassword) { setError('The passwords do not match.'); return }
    setSubmitting(true)
    setError('')
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) { setError(updateError.message); return }
      await supabase.auth.signOut()
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
      onDone()
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Unable to update password. Request a fresh reset link.')
    } finally { setSubmitting(false) }
  }

  return <AuthPageShell onBack={() => { window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`); void onCancel() }} kicker="SECURE ACCOUNT UPDATE" title={<>Make it<br /><em>yours.</em></>} description="Choose a new password for your SMC inventory account. Use at least 8 characters.">
    <form onSubmit={updatePassword}><label>New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Type it again" /></label>{error && <div className="login-error" role="alert">{error}</div>}<button className="market-button" type="submit" disabled={submitting}>{submitting ? 'Updating password…' : 'Update password'} <span>↗</span></button></form>
  </AuthPageShell>
}

function AuthPageShell({ onBack, kicker, title, description, children }: { onBack: () => void; kicker: string; title: React.ReactNode; description: string; children: React.ReactNode }) {
  return <main className="login-page"><button className="login-back" onClick={onBack}>← Back to sign in</button><section className="login-card"><div className="login-brand"><span className="market-brand-seal"><span>SM</span><i>✳</i></span><span><b>special</b><strong>mahableshwar<br />chana</strong></span></div><span className="market-kicker"><i /> {kicker}</span><h1>{title}</h1><p>{description}</p>{children}<small className="login-footnote">Your password is securely managed by Supabase.</small></section><div className="login-landscape"><div className="place-sun"/><div className="place-hill hill-back"/><div className="place-hill hill-mid"/><div className="place-hill hill-front"/><span>MAHABALESHWAR · OUR HAPPY PLACE</span></div></main>
}

function InventoryWorkspace({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [products, setProducts] = useState<UiProduct[]>([])
  const [stores, setStores] = useState<InventoryStore[]>([])
  const [section, setSection] = useState<Section>('Home')
  const [activeStore, setActiveStore] = useState('')
  const [state, setState] = useState<InventoryState>(emptyInventory)
  const [modal, setModal] = useState<Modal>(null)
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [catalogSubmitting, setCatalogSubmitting] = useState(false)
  const [loadError, setLoadError] = useState('')
  const submitLock = useRef(false)

  async function loadWorkspace() {
    if (!supabase) { setLoadError('Supabase is not configured.'); setLoading(false); return }
    setLoading(true)
    setLoadError('')
    const profileResult = await supabase.from('profiles').select('user_id, role, store_id, display_name').eq('user_id', session.user.id).maybeSingle()
    if (profileResult.error) { setLoadError(profileResult.error.message); setLoading(false); return }
    if (!profileResult.data) { setLoadError('Your account does not have an inventory profile yet. Ask an administrator to assign your role and store.'); setLoading(false); return }
    const nextProfile = profileResult.data as UserProfile

    const [productsResult, storesResult, storeInventoryResult, godownResult, transactionsResult, actorsResult] = await Promise.all([
      supabase.from('products').select('id, name, sku, unit, active').eq('active', true).order('name'),
      supabase.from('stores').select('id, name, location, active').eq('active', true).order('name'),
      supabase.from('store_inventory').select('store_id, product_id, quantity_kg'),
      nextProfile.role === 'admin' ? supabase.from('godown_inventory').select('product_id, quantity_kg') : Promise.resolve({ data: [], error: null }),
      supabase.from('inventory_transactions').select('id, transaction_type, product_id, quantity_kg, source_store_id, destination_store_id, source_location, destination_location, actor_id, occurred_at, reference, notes').order('occurred_at', { ascending: false }).limit(100),
      nextProfile.role === 'admin' ? supabase.from('profiles').select('user_id, display_name') : Promise.resolve({ data: [], error: null }),
    ])
    const failed = [productsResult.error, storesResult.error, storeInventoryResult.error, godownResult.error, transactionsResult.error, actorsResult.error].find(Boolean)
    if (failed) { setLoadError(failed.message); setLoading(false); return }

    const productRows = (productsResult.data ?? []) as (UiProduct & { active: boolean })[]
    const storeRows = (storesResult.data ?? []) as InventoryStore[]
    const productsById = new Map(productRows.map((product) => [product.id, product]))
    const storesById = new Map(storeRows.map((store) => [store.id, store]))
    const actorsById = new Map(((actorsResult.data ?? []) as { user_id: string; display_name: string }[]).map((actor) => [actor.user_id, actor.display_name]))
    const storeBalances: InventoryState['stores'] = {}
    for (const row of (storeInventoryResult.data ?? []) as { store_id: string; product_id: string; quantity_kg: number | string }[]) {
      storeBalances[row.store_id] ??= {}
      storeBalances[row.store_id][row.product_id] = Number(row.quantity_kg)
    }
    const godownBalances: InventoryState['godown'] = {}
    for (const row of (godownResult.data ?? []) as { product_id: string; quantity_kg: number | string }[]) godownBalances[row.product_id] = Number(row.quantity_kg)
    const activity: Activity[] = ((transactionsResult.data ?? []) as {
      id: string; transaction_type: TransactionType; product_id: string; quantity_kg: number | string;
      source_store_id: string | null; destination_store_id: string | null; source_location: string;
      destination_location: string; actor_id: string; occurred_at: string; reference: string | null; notes: string | null
    }[]).map((transaction) => {
      const occurredAt = new Date(transaction.occurred_at)
      const today = new Date().toDateString() === occurredAt.toDateString()
      return {
        id: transaction.id, type: transaction.transaction_type, productId: transaction.product_id,
        productName: productsById.get(transaction.product_id)?.name ?? 'Product', quantity: Number(transaction.quantity_kg),
        at: `${today ? 'Today, ' : `${occurredAt.toLocaleDateString()}, `}${occurredAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
        source: storesById.get(transaction.source_store_id ?? '')?.name ?? transaction.source_location,
        destination: storesById.get(transaction.destination_store_id ?? '')?.name ?? transaction.destination_location,
        actor: actorsById.get(transaction.actor_id) || (transaction.actor_id === session.user.id ? nextProfile.display_name : transaction.transaction_type === 'STORE_TO_STORE' || transaction.transaction_type === 'GODOWN_TO_STORE' ? 'Administrator' : 'Store team'),
        reference: transaction.reference ?? undefined, notes: transaction.notes ?? undefined,
      }
    })

    setProfile(nextProfile)
    setProducts(productRows.map((product) => ({ ...product, category: product.sku })))
    setStores(storeRows)
    setState({ godown: godownBalances, stores: storeBalances, activity })
    setActiveStore(nextProfile.store_id ?? storeRows[0]?.id ?? '')
    setLoading(false)
  }

  useEffect(() => {
    void loadWorkspace().catch((error: unknown) => {
      setLoadError(error instanceof Error ? error.message : 'Unable to load inventory data from Supabase.')
      setLoading(false)
    })
  }, [session.user.id])

  const role = profile?.role ?? 'store'
  const storeName = stores.find((store) => store.id === activeStore)?.name ?? 'Assigned store'
  const stockFor = (storeId: string, productId: string) => state.stores[storeId]?.[productId] ?? 0
  const totalStock = (productId: string) => Object.values(state.stores).reduce((sum, inventory) => sum + (inventory[productId] ?? 0), 0)
  const scopedActivity = useMemo(() => role === 'admin'
    ? state.activity
    : state.activity.filter((item) => item.source === storeName || item.destination === storeName), [role, state.activity, storeName])

  async function submitMovement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile || !supabase || submitLock.current) return
    submitLock.current = true
    const form = new FormData(event.currentTarget)
    const requestId = event.currentTarget.dataset.requestId
    const productId = String(form.get('product') || '')
    const quantity = Number(form.get('quantity'))
    const reference = String(form.get('reference') || '').trim()
    const notes = String(form.get('notes') || '').trim()
    const enteredDate = String(form.get('date') || '')
    const occurredAt = enteredDate ? new Date(enteredDate).toISOString() : new Date().toISOString()
    setSubmitting(true)
    try {
      if (modal === 'stockout') {
        await recordStockOut({ productId, quantityKg: quantity, occurredAt, storeId: role === 'admin' ? String(form.get('store')) : undefined, customerReference: reference, notes, requestId })
      } else if (modal === 'transfer') {
        const source = String(form.get('source'))
        if (source === 'godown') {
          await transferFromGodown({ storeId: String(form.get('destination')), productId, quantityKg: quantity, occurredAt, reference, notes, requestId })
        } else {
          await transferBetweenStores({ sourceStoreId: source, destinationStoreId: String(form.get('destination')), productId, quantityKg: quantity, transferAt: occurredAt, reference, notes, requestId })
        }
      } else if (modal === 'godown') {
        await transferFromGodown({ storeId: String(form.get('store')), productId, quantityKg: quantity, occurredAt, reference, notes, requestId })
      } else if (modal === 'stockin') {
        await receiveGodownStock({ productId, quantityKg: quantity, occurredAt, reference, notes, requestId })
      }
      await loadWorkspace()
      setModal(null)
      setNotice('Inventory movement recorded successfully')
      window.setTimeout(() => setNotice(''), 3500)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to record movement')
      window.setTimeout(() => setNotice(''), 5000)
    } finally { submitLock.current = false; setSubmitting(false) }
  }

  async function createCatalogItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (role !== 'admin' || !supabase || catalogSubmitting) return
    setCatalogSubmitting(true)
    const form = new FormData(event.currentTarget)
    try {
      if (modal === 'new-store') {
        const name = String(form.get('name') || '').trim()
        const location = String(form.get('location') || '').trim()
        if (!name) throw new Error('Store name is required.')
        const { error } = await supabase.from('stores').insert({ name, location, active: true })
        if (error) throw error
      } else if (modal === 'new-product') {
        const name = String(form.get('name') || '').trim()
        const sku = String(form.get('sku') || '').trim().toUpperCase()
        if (!name) throw new Error('Product name is required.')
        if (!sku) throw new Error('Product SKU is required.')
        const { error } = await supabase.from('products').insert({ name, sku, unit: 'kg', active: true })
        if (error) throw error
      }
      setModal(null)
      await loadWorkspace()
      setNotice(`${modal === 'new-store' ? 'Store' : 'Product'} created successfully`)
      window.setTimeout(() => setNotice(''), 3500)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to create item')
      window.setTimeout(() => setNotice(''), 5000)
    } finally { setCatalogSubmitting(false) }
  }

  if (loading) return <div className="auth-loading"><span className="auth-spinner" /> Loading inventory from Supabase…</div>
  if (loadError || !profile) return <main className="profile-error"><section><span className="market-kicker"><i /> INVENTORY PORTAL</span><h1>We couldn’t load<br />your <em>workspace.</em></h1><p>{loadError || 'Your account profile was not found.'}</p><button className="button button-secondary" onClick={() => void loadWorkspace()}>Try again</button><button className="profile-signout" onClick={onSignOut}>Sign out</button></section></main>

  const navigation: { name: Section; icon: typeof LayoutDashboard }[] = [
    { name: 'Home', icon: LayoutDashboard }, { name: 'Stock', icon: Boxes },
    ...(role === 'admin' ? [{ name: 'Stores' as Section, icon: StoreIcon }] : [{ name: 'Stock Out' as Section, icon: TrendingDown }]),
    { name: 'More', icon: MoreHorizontal },
  ]

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#home" onClick={() => setSection('Home')}>
          <span className="brand-mark"><span>smc</span></span>
          <span className="brand-copy"><strong>SMC inventory</strong><small>MAHABLESHWAR CHANA</small></span>
        </a>
        <div className="workspace-switch"><span className="workspace-dot" /><span><b>Production workspace</b><small>Special Mahableshwar Chana</small></span><ChevronDown size={15} /></div>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map(({ name, icon: Icon }) => <button key={name} onClick={() => setSection(name)} className={section === name ? 'nav-item active' : 'nav-item'}><Icon size={18} strokeWidth={1.8} /><span>{name}</span>{name === 'Stock' && <span className="nav-count">{products.length}</span>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><CircleHelp size={17} /></div><b>Need a hand?</b><p>Get help managing your inventory.</p><button onClick={() => setSection('More')}>Visit help center <ChevronRight size={14} /></button></div>
          <div className="profile-row"><div className="avatar">{(profile.display_name || session.user.email || 'SM').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div><span className="profile-text"><b>{profile.display_name || session.user.email}</b><small>{role === 'admin' ? 'Administrator' : storeName}</small></span><button className="profile-signout-icon" aria-label="Sign out" onClick={onSignOut}><LogOut size={16} /></button></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="breadcrumbs"><button className="crumb-home" onClick={onSignOut}>SMC</button><ChevronRight size={14} /><b>{section}</b></div><div className="top-actions"><label className="search-box"><Search size={16} /><input placeholder="Search anything..." value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label><span className="top-divider" /><span className="role-picker"><ShieldCheck size={15} /><span>{role === 'admin' ? 'Administrator' : 'Store user'}</span></span><button className="icon-button" aria-label="Sign out" title="Sign out" onClick={onSignOut}><LogOut size={17} /></button></div></header>
        <div className="content-wrap">
          <div className="page-heading"><div><div className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()} <span>·</span> {role === 'admin' ? 'ALL LOCATIONS' : storeName.toUpperCase()}</div><h1>{section === 'Home' ? `Good morning, ${profile.display_name || 'there'}` : section === 'Stock Out' ? 'Record stock out' : section === 'More' ? 'More' : section}</h1><p>{section === 'Home' ? 'Here’s what’s happening across your inventory today.' : section === 'Stock' ? 'A clear view of your product quantities and movement.' : section === 'Stores' ? 'Manage locations and move stock where it’s needed.' : section === 'Stock Out' ? 'Log today’s sales and keep store balances accurate.' : 'Your workspace tools and account settings.'}</p></div><div className="heading-actions">{role === 'admin' && section === 'Stock' && <button className="button button-primary" onClick={() => setModal('new-product')}><Plus size={16} /> New product</button>}{role === 'admin' && <><button className="button button-secondary" onClick={() => setModal('stockin')}><Plus size={16} /> Add godown stock</button><button className="button button-secondary" onClick={() => setModal('godown')}><ArrowDownLeft size={16} /> To store</button></>}{(section === 'Stock Out' || (role === 'store' && section === 'Home')) && <button className="button button-primary" onClick={() => setModal('stockout')}><TrendingDown size={16} /> Record stock out</button>}{role === 'admin' && section === 'Stores' && <><button className="button button-secondary" onClick={() => setModal('new-store')}><Plus size={16} /> New store</button><button className="button button-primary" onClick={() => setModal('transfer')}><ArrowLeftRight size={16} /> Store transfer</button></>}</div></div>

          {section === 'Home' && <Dashboard role={role} state={state} products={products} stores={stores} activeStore={activeStore} storeName={storeName} totalStock={totalStock} stockFor={stockFor} activity={scopedActivity} onGo={setSection} onStockOut={() => setModal('stockout')} onTransfer={() => setModal('transfer')} />}
          {section === 'Stock' && <StockTable role={role} state={state} products={products} stores={stores} totalStock={totalStock} stockFor={stockFor} activeStore={activeStore} query={query} onStockOut={() => setModal('stockout')} />}
          {section === 'Stores' && role === 'admin' && <StoresPage stores={stores} products={products} stockFor={stockFor} onTransfer={() => setModal('transfer')} onChoose={(id) => { setActiveStore(id); setSection('Stock') }} />}
          {section === 'Stock Out' && role === 'store' && <StockOutPage state={state} products={products} activeStore={activeStore} storeName={storeName} onRecord={() => setModal('stockout')} />}
          {section === 'More' && <MorePage role={role} storeName={storeName} activity={scopedActivity} onSignOut={onSignOut} />}
          {role === 'store' && section === 'Stores' && <StockTable role={role} state={state} products={products} stores={stores} totalStock={totalStock} stockFor={stockFor} activeStore={activeStore} query={query} onStockOut={() => setModal('stockout')} />}
          {notice && <div className={notice.includes('successfully') ? 'toast success' : 'toast error'}>{notice}</div>}
        </div>
        <footer className="footer"><span>© 2026 Special Mahableshwar Chana</span><span><i className="status-dot" /> All systems operational</span></footer>
      </main>
      {(modal === 'new-store' || modal === 'new-product') && <CatalogModal type={modal} submitting={catalogSubmitting} onClose={() => setModal(null)} onSubmit={createCatalogItem} />}
      {modal && !['new-store', 'new-product'].includes(modal) && <MovementModal type={modal as Exclude<Modal, 'new-store' | 'new-product' | null>} role={role} state={state} products={products} stores={stores} activeStore={activeStore} stockFor={stockFor} submitting={submitting} onClose={() => setModal(null)} onSubmit={submitMovement} />}
    </div>
  )
}

function LandingPage({ onOpenInventory }: { onOpenInventory: () => void }) {
  const items = [
    { name: 'Salted Chana', flavor: 'A little salt. A lot of crunch.', tone: 'salted', number: '01', tag: 'THE CLASSIC', mark: 'S' },
    { name: 'Peri-Peri Chana', flavor: 'A bright, cheeky little kick.', tone: 'peri', number: '02', tag: 'TURN UP THE HEAT', mark: 'P' },
    { name: 'Salted Peanuts', flavor: 'Golden, savoury, gone too soon.', tone: 'peanuts', number: '03', tag: 'THE SNACKABLE', mark: 'S' },
    { name: 'Peri-Peri Peanuts', flavor: 'Peanut crunch meets a fiery twist.', tone: 'peanut-peri', number: '04', tag: 'A LITTLE EXTRA', mark: 'P' },
  ]

  return <div className="market-site">
    <div className="market-topline"><span>GOOD THINGS FROM THE HILLS</span><span>INSPIRED BY MAHABALESHWAR, MADE FOR YOUR EVERYDAY</span><span>SMALL BATCHES · BIG CRUNCH</span></div>
    <header className="market-header">
      <BrandLogo />
      <nav className="market-nav" aria-label="Main navigation"><a href="#snacks">Our snacks</a><a href="#our-place">Our place</a><a href="#promise">The good stuff</a><a href="#visit">Find us</a></nav>
      <a className="market-order" href="mailto:hello@specialmahableshwar.com?subject=Hello%20SMC">Say hello <span>↗</span></a>
    </header>

    <main>
      <section className="market-hero" id="home">
        <div className="hero-copy"><span className="market-kicker"><i /> A CRUNCH WITH A LITTLE HILL-STATION SOUL</span><h1>A little<br />crunch. A lot<br />of <em>Mahabaleshwar.</em></h1><p>Meet your new anytime snack: feel-good chana and peanuts with a flavourful little nod to the hills we call home.</p><div className="hero-actions"><a className="market-button" href="#snacks">Find your crunch <span>↓</span></a><span className="hero-note">FOUR FLAVOURS.<br />ZERO BORING BITES.</span></div><div className="hero-stamp"><span>MADE FOR<br /><b>SNACK TIME</b></span><i>✳</i></div></div>
        <div className="hero-art" aria-label="Mahabaleshwar chana and peanuts, with the Western Ghats in the background">
          <div className="hero-sun" /><span className="art-label label-one">WESTERN GHATS <i>↗</i></span><span className="art-label label-two">A PLACE TO SLOW DOWN</span>
          <svg className="hero-snack-ridges" viewBox="0 0 760 590" role="img" aria-label="Rolling mountain-like waves made from chana and peanuts">
            <defs>
              <clipPath id="chana-ridge-back"><path d="M0 319 C76 290 101 207 185 211 C264 215 276 298 356 282 C439 266 457 195 531 211 C621 232 658 297 760 247 L760 590 L0 590 Z" /></clipPath>
              <clipPath id="chana-ridge-middle"><path d="M0 384 C82 346 135 360 207 326 C284 289 334 355 404 355 C482 354 524 304 594 325 C664 345 701 388 760 356 L760 590 L0 590 Z" /></clipPath>
              <clipPath id="chana-ridge-front"><path d="M0 460 C83 420 150 451 227 414 C309 375 353 437 430 427 C512 416 564 375 630 402 C684 424 717 458 760 431 L760 590 L0 590 Z" /></clipPath>
            </defs>
            <image href={`${import.meta.env.BASE_URL}images/WhatsApp%20Image%202026-12-25%20at%205.05.25%20PM.jpeg`} x="0" y="0" width="760" height="590" preserveAspectRatio="xMidYMid slice" clipPath="url(#chana-ridge-back)" />
            <path d="M0 319 C76 290 101 207 185 211 C264 215 276 298 356 282 C439 266 457 195 531 211 C621 232 658 297 760 247" fill="none" stroke="#f3d9a2" strokeWidth="5" opacity=".85" />
            <image href={`${import.meta.env.BASE_URL}images/WhatsApp%20Image%202026-12-25%20at%205.06.30%20PM.jpeg`} x="0" y="15" width="760" height="590" preserveAspectRatio="xMidYMid slice" clipPath="url(#chana-ridge-middle)" />
            <path d="M0 384 C82 346 135 360 207 326 C284 289 334 355 404 355 C482 354 524 304 594 325 C664 345 701 388 760 356" fill="none" stroke="#f2d394" strokeWidth="5" opacity=".88" />
            <image href={`${import.meta.env.BASE_URL}images/WhatsApp%20Image%202026-12-25%20at%205.06.32%20PM.jpeg`} x="0" y="-12" width="760" height="620" preserveAspectRatio="xMidYMid slice" clipPath="url(#chana-ridge-front)" />
            <path d="M0 460 C83 420 150 451 227 414 C309 375 353 437 430 427 C512 416 564 375 630 402 C684 424 717 458 760 431" fill="none" stroke="#f8e6bf" strokeWidth="6" opacity=".9" />
            <g fill="#f8e6bf" opacity=".88"><circle cx="100" cy="388" r="4"/><circle cx="116" cy="381" r="2.5"/><circle cx="641" cy="354" r="4"/><circle cx="658" cy="361" r="2.5"/><circle cx="283" cy="478" r="3"/><circle cx="302" cy="470" r="2"/></g>
          </svg>
          <div className="hero-art-caption"><span>18° 55' N<br />73° 39' E</span><span>OUR HAPPY PLACE<br /><b>MAHABALESHWAR, INDIA</b></span></div>
          <span className="hero-art-side">A HILLSIDE KIND OF HAPPY · A HILLSIDE KIND OF HAPPY ·</span>
        </div>
        <div className="hero-bottomline"><span>SCROLL A LITTLE, SNACK A LOT <b>↓</b></span><span>CHANA <i>✳</i> PEANUTS <i>✳</i> GOOD MOOD</span></div>
      </section>

      <section className="snack-section" id="snacks"><div className="section-heading"><div><span className="market-kicker"><i /> YOUR SNACK-TIME LINE-UP</span><h2>Small bites.<br /><em>Big main-character energy.</em></h2></div><p>For the commute, the catch-up, the “just one more” and everything delicious in between.</p></div>
        <div className="snack-grid">{items.map((item) => {
          const image = item.name === 'Salted Chana' ? 'spiced-chana.jpg' : item.name === 'Peri-Peri Chana' ? 'chana-peanuts-hero.jpg' : item.name === 'Salted Peanuts' ? 'salted-peanuts.jpg' : 'masala-namkeen.jpg'
          return <article className={`snack-card ${item.tone}`} key={item.name}><div className="snack-art"><span className="snack-number">{item.number} / 04</span><span className="snack-spark">✳</span><img className="snack-photo" src={`${import.meta.env.BASE_URL}images/${image}`} alt={item.name} onLoad={(event) => event.currentTarget.parentElement?.classList.add('has-photo')} onError={(event) => { event.currentTarget.style.display = 'none' }} /><div className="snack-pack"><div className="pack-top"><span>SMC</span><i>✳</i></div><div className="pack-name">SPECIAL<br /><b>MAHABLESHWAR</b></div><span className="pack-ingredient">{item.name.includes('Peanuts') ? 'PEANUTS' : 'ROASTED CHANA'}</span><div className="pack-bowl"><span>{item.mark}</span><i /><i /><i /><i /><i /></div><div className="pack-bottom"><span>{item.name.startsWith('Peri') ? 'A FIERY LITTLE TWIST' : 'A HILL-SIDE CLASSIC'}</span><b>CRUNCH<br />HAPPY.</b></div></div><span className="snack-tag">{item.tag}</span></div><div className="snack-info"><div><h3>{item.name}</h3><p>{item.flavor}</p></div><span className="snack-arrow">↗</span></div></article>
        })}</div>
        <div className="snack-footnote"><span><i>✳</i> FOUR WAYS TO FIND YOUR FAVOURITE</span><span>GOOD THINGS COME IN CRUNCHY PACKAGES.</span></div>
      </section>

      <section className="place-section" id="our-place"><div className="place-image"><div className="place-sun"/><div className="place-hill hill-back"/><div className="place-hill hill-mid"/><div className="place-hill hill-front"/><span className="place-illustration-label">A POSTCARD FROM THE GHATS</span><span className="place-coordinates">MAHABALESHWAR · 1,353 M</span><span className="place-flower">✳</span></div><div className="place-copy"><span className="market-kicker"><i /> A LITTLE PLACE WITH A LOT OF HEART</span><h2>From the hills,<br />with <em>a happy crunch.</em></h2><p>Mahabaleshwar has a way of making you pause: misty mornings, winding roads, and that fresh-air feeling. We bring a little of that easygoing hill-station spirit to your snack break.</p><p>Nothing complicated. Just familiar favourites, a playful sprinkle of flavour, and a reminder that the best moments are often the little ones.</p><a className="text-link" href="#promise">A little more about us <span>↗</span></a><span className="place-doodle">made of<br /><b>little joys</b><i>♡</i></span></div></section>

      <section className="map-section" id="visit"><div className="map-copy"><span className="market-kicker"><i /> TAKE THE SCENIC ROUTE</span><h2>Come find us<br /><em>in the hills.</em></h2><p>Our story starts in Mahabaleshwar, Maharashtra. Tap below to open directions in your map app or browser.</p><div className="map-actions"><a className="market-button" href="https://www.google.com/maps/search/?api=1&query=Mahabaleshwar%2C%20Maharashtra" target="_blank" rel="noreferrer">Open Google Maps <span>↗</span></a><a className="map-text-link" href="https://maps.apple.com/?q=Mahabaleshwar%2C%20Maharashtra" target="_blank" rel="noreferrer">Open Apple Maps <span>↗</span></a></div><small>Map links open the app if available, otherwise your browser.</small></div><div className="map-frame"><iframe title="Map of Mahabaleshwar, Maharashtra" src="https://maps.google.com/maps?q=Mahabaleshwar%2C%20Maharashtra&t=&z=12&ie=UTF8&iwloc=&output=embed" loading="lazy" referrerPolicy="no-referrer-when-downgrade" /><a className="map-pin-link" href="https://www.google.com/maps/search/?api=1&query=Mahabaleshwar%2C%20Maharashtra" target="_blank" rel="noreferrer"><span>↗</span> Open larger map</a></div></section>

      <section className="promise-section" id="promise"><span className="market-kicker"><i /> THE SMC STATE OF MIND</span><h2>Good company.<br /><em>Better crunch.</em></h2><div className="promise-row"><div><span>01</span><b>Made for sharing</b><p>Pass the pack around. Or keep it close. We get it.</p></div><div><span>02</span><b>Flavour with a little flair</b><p>Classic salted or a peri-peri plot twist? Your call.</p></div><div><span>03</span><b>A hill-station kind of happy</b><p>A little Mahabaleshwar warmth, wherever you snack.</p></div></div><a className="market-button" href="mailto:hello@specialmahableshwar.com?subject=Where%20can%20I%20find%20SMC">Find your happy place <span>↗</span></a><span className="promise-flower flower-left">✳</span><span className="promise-flower flower-right">✳</span></section>
    </main>
    <footer className="market-footer"><BrandLogo footer /><span>MADE WITH A LITTLE HILL-STATION HEART.</span><span>© 2026 SMC <i>✳</i> MAHABALESHWAR, INDIA</span><button className="inventory-entry" onClick={onOpenInventory}>Inventory portal <span>↗</span></button></footer>
  </div>
}

function Dashboard({ role, state, products, stores, activeStore, storeName, totalStock, stockFor, activity, onGo, onStockOut, onTransfer }: {
  role: Role; state: InventoryState; products: UiProduct[]; stores: InventoryStore[]; activeStore: string; storeName: string; totalStock: (productId: string) => number
  stockFor: (storeId: string, productId: string) => number; activity: Activity[]; onGo: (section: Section) => void
  onStockOut: () => void; onTransfer: () => void
}) {
  const godownTotal = products.reduce((sum, product) => sum + (state.godown[product.id] ?? 0), 0)
  const storeTotal = products.reduce((sum, product) => sum + totalStock(product.id), 0)
  const scopedTotal = products.reduce((sum, product) => sum + stockFor(activeStore, product.id), 0)
  const todayOut = activity.filter((item) => item.type === 'STOCK_OUT' && item.at.startsWith('Today')).reduce((sum, item) => sum + item.quantity, 0)
  const todayGodown = activity.filter((item) => item.type === 'GODOWN_TO_STORE' && item.at.startsWith('Today')).reduce((sum, item) => sum + item.quantity, 0)
  const todayTransfers = activity.filter((item) => item.type === 'STORE_TO_STORE' && item.at.startsWith('Today')).reduce((sum, item) => sum + item.quantity, 0)
  return <>
    <div className={role === 'admin' ? 'metric-grid' : 'metric-grid store-metrics'}>{role === 'admin' ? <>
      <Metric title="Godown stock" value={godownTotal} unit="kg" icon={Warehouse} tone="sage" caption="Across all active products" />
      <Metric title="Stock in stores" value={storeTotal} unit="kg" icon={StoreIcon} tone="blue" caption={`${stores.length} active locations`} />
      <Metric title="Combined inventory" value={godownTotal + storeTotal} unit="kg" icon={Package} tone="lavender" caption="Godown + all stores" />
      <Metric title="Today’s stock out" value={todayOut} unit="kg" icon={TrendingDown} tone="amber" caption="Across all locations" />
    </> : <>
      <Metric title="Current store stock" value={scopedTotal} unit="kg" icon={Boxes} tone="sage" caption={storeName} />
      <Metric title="Today’s stock received" value={activity.filter((item) => item.type === 'GODOWN_TO_STORE' && item.destination === storeName && item.at.startsWith('Today')).reduce((sum, item) => sum + item.quantity, 0)} unit="kg" icon={ArrowDownLeft} tone="blue" caption="From godown" />
      <Metric title="Today’s stock out" value={todayOut} unit="kg" icon={TrendingDown} tone="amber" caption="Recorded today" />
      <Metric title="Incoming transfers" value={activity.filter((item) => item.type === 'STORE_TO_STORE' && item.destination === storeName && item.at.startsWith('Today')).reduce((sum, item) => sum + item.quantity, 0)} unit="kg" icon={ArrowDownLeft} tone="lavender" caption="From another store" />
      <Metric title="Outgoing transfers" value={activity.filter((item) => item.type === 'STORE_TO_STORE' && item.source === storeName && item.at.startsWith('Today')).reduce((sum, item) => sum + item.quantity, 0)} unit="kg" icon={ArrowUpRight} tone="blue" caption="To another store" />
    </>}</div>
    <div className="dashboard-grid"><section className="panel inventory-panel"><div className="panel-heading"><div><h2>{role === 'admin' ? 'Inventory overview' : 'Your store inventory'}</h2><p>{role === 'admin' ? 'Stock levels across all active locations' : 'Current quantities available at your store'}</p></div><button className="text-button" onClick={() => onGo('Stock')}>View stock <ChevronRight size={15} /></button></div><div className="inventory-list">{products.map((product) => { const quantity = role === 'admin' ? totalStock(product.id) : stockFor(activeStore, product.id); const percentage = Math.min(100, Math.round(quantity / (role === 'admin' ? 100 : 50) * 100)); return <div className="inventory-row" key={product.id}><div className="product-avatar">{product.id === 'chana' ? 'च' : 'म'}</div><div className="inventory-product"><b>{product.name}</b><small>{product.sku} <span>·</span> {product.category}</small></div><div className="stock-progress"><div className="progress-meta"><span>In stock</span><b>{quantity} kg</b></div><div className="progress-track"><i style={{ width: `${percentage}%` }} /></div></div><span className={quantity < 10 ? 'stock-status low' : 'stock-status'}>{quantity < 10 ? 'Low stock' : 'Healthy'}</span></div> })}</div><div className="inventory-footer"><span><i className="legend-dot" /> Available stock</span><span>Updated just now</span></div></section>
      <section className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Latest stock movements</p></div><button className="icon-button subtle" aria-label="Activity options"><MoreHorizontal size={19} /></button></div><ActivityList activity={activity.slice(0, 4)} /><button className="activity-link" onClick={() => onGo('More')}>View activity history <ChevronRight size={15} /></button></section></div>
    {role === 'admin' ? <div className="bottom-grid"><section className="panel movement-panel"><div className="panel-heading"><div><h2>Today’s movements</h2><p>A quick summary of stock activity</p></div><span className="today-pill"><span /> TODAY</span></div><div className="movement-stats"><div><span className="movement-icon received"><ArrowDownLeft size={17} /></span><span><small>Godown transfers</small><b>{todayGodown} <em>kg</em></b></span></div><div><span className="movement-icon store-move"><ArrowLeftRight size={17} /></span><span><small>Store-to-store</small><b>{todayTransfers} <em>kg</em></b></span></div><div><span className="movement-icon sold"><ArrowUpRight size={17} /></span><span><small>Stock out</small><b>{todayOut} <em>kg</em></b></span></div></div></section><section className="quick-card"><span className="quick-icon"><Command size={17} /></span><div><h2>Quick actions</h2><p>Common inventory tasks, one click away.</p></div><div className="quick-actions"><button onClick={() => onGo('Stock')}><Plus size={15} /> Add stock</button><button onClick={onTransfer}><ArrowLeftRight size={15} /> Transfer stock</button></div></section></div> : <div className="store-action-banner"><div className="banner-icon"><TrendingDown size={19} /></div><div><b>Log today’s sales</b><p>Keep your stock accurate by recording outgoing product.</p></div><button className="button button-primary" onClick={onStockOut}>Record stock out <ChevronRight size={15} /></button></div>}
  </>
}

function Metric({ title, value, unit, icon: Icon, tone, caption }: { title: string; value: number; unit: string; icon: typeof Boxes; tone: string; caption: string }) {
  return <section className="metric-card"><div className="metric-top"><span>{title}</span><span className={`metric-icon ${tone}`}><Icon size={17} strokeWidth={1.8} /></span></div><div className="metric-value">{value.toLocaleString()} <small>{unit}</small></div><div className="metric-caption">{caption}</div></section>
}

function ActivityList({ activity }: { activity: Activity[] }) {
  if (!activity.length) return <div className="empty-activity">No inventory activity yet.</div>
  return <div className="activity-list">{activity.map((item) => { const isOut = item.type === 'STOCK_OUT'; const isMove = item.type === 'STORE_TO_STORE'; return <div className="activity-item" key={item.id}><span className={`activity-symbol ${isOut ? 'out' : isMove ? 'transfer' : 'in'}`}>{isOut ? <ArrowUpRight size={15} /> : isMove ? <ArrowLeftRight size={15} /> : <ArrowDownLeft size={15} />}</span><div className="activity-details"><b>{transactionLabel(item.type)} <span>· {item.productName}</span></b><small>{item.source} {isMove ? '→' : '·'} {item.destination}</small><small className="activity-time"><Clock3 size={11} /> {item.at} <span>by {item.actor}</span></small><small className="activity-time">TX {item.id.slice(0, 8).toUpperCase()}</small></div><strong className={isOut ? 'quantity negative' : 'quantity'}>{isOut ? '−' : '+'}{item.quantity} <small>kg</small></strong></div> })}</div>
}

function StockTable({ role, state, products, stores, totalStock, stockFor, activeStore, query, onStockOut }: { role: Role; state: InventoryState; products: UiProduct[]; stores: InventoryStore[]; totalStock: (productId: string) => number; stockFor: (storeId: string, productId: string) => number; activeStore: string; query: string; onStockOut: () => void }) {
  const filtered = products.filter((item) => `${item.name} ${item.sku}`.toLowerCase().includes(query.toLowerCase()))
  return <section className="panel table-panel"><div className="table-toolbar"><div className="filter-tabs"><button className="selected">All products <span>{products.length}</span></button><button>Low stock <span>0</span></button></div><button className="button button-primary small" onClick={onStockOut}><TrendingDown size={15} /> Stock out</button></div><div className="table-wrap"><table><thead><tr><th>PRODUCT</th>{role === 'admin' && <th>GODOWN</th>}{(role === 'admin' ? stores : stores.filter((item) => item.id === activeStore)).map((store) => <th key={store.id}>{store.name.toUpperCase()}</th>)}<th>TOTAL AVAILABLE</th><th>STATUS</th></tr></thead><tbody>{filtered.map((product) => { const total = totalStock(product.id); return <tr key={product.id}><td><div className="table-product"><span className="product-avatar">{product.id === 'chana' ? 'च' : 'म'}</span><span><b>{product.name}</b><small>{product.sku} · {product.category}</small></span></div></td>{role === 'admin' && <td><b>{state.godown[product.id] ?? 0}</b> kg</td>}{(role === 'admin' ? stores : stores.filter((item) => item.id === activeStore)).map((store) => <td key={store.id}>{stockFor(store.id, product.id)} kg</td>)}<td><b>{role === 'admin' ? total + (state.godown[product.id] ?? 0) : stockFor(activeStore, product.id)}</b> kg</td><td><span className="status-label"><i /> In stock</span></td></tr> })}</tbody></table></div><div className="table-pagination"><span>Showing {filtered.length} of {products.length} products</span><div><button disabled>Previous</button><button>Next</button></div></div></section>
}

function StoresPage({ stores, products, stockFor, onTransfer, onChoose }: { stores: InventoryStore[]; products: UiProduct[]; stockFor: (storeId: string, productId: string) => number; onTransfer: () => void; onChoose: (id: string) => void }) {
  return <><div className="store-cards">{stores.map((store) => <section className="panel store-card" key={store.id}><div className="store-card-top"><span className="store-card-icon"><StoreIcon size={19} /></span><span className="active-badge"><i /> Active</span></div><h2>{store.name}</h2><p>{store.location}</p><div className="store-card-stock"><span>Available inventory</span><b>{products.reduce((sum, product) => sum + stockFor(store.id, product.id), 0)} <small>kg</small></b></div><div className="store-card-products"><span>{products.length} products tracked</span><div className="stacked-dots"><i /><i /><i /></div></div><div className="store-card-actions"><button onClick={() => onChoose(store.id)}>View inventory <ChevronRight size={15} /></button><button aria-label={`More options for ${store.name}`}><MoreHorizontal size={18} /></button></div></section>)}</div><section className="transfer-callout"><div className="transfer-callout-icon"><ArrowLeftRight size={19} /></div><div><b>Need to rebalance stock?</b><p>Move inventory between stores without changing your combined stock.</p></div><button className="button button-primary" onClick={onTransfer}>Start a transfer <ChevronRight size={15} /></button></section><section className="panel store-ledger"><div className="panel-heading"><div><h2>Store inventory snapshot</h2><p>Balances by location and product</p></div></div><div className="table-wrap"><table><thead><tr><th>STORE</th>{products.map((product) => <th key={product.id}>{product.name.toUpperCase()}</th>)}<th>COMBINED</th></tr></thead><tbody>{stores.map((store) => { const total = products.reduce((sum, product) => sum + stockFor(store.id, product.id), 0); return <tr key={store.id}><td><div className="store-table-name"><StoreIcon size={16} /><b>{store.name}</b></div></td>{products.map((product) => <td key={product.id}>{stockFor(store.id, product.id)} kg</td>)}<td><b>{total} kg</b></td></tr> })}</tbody></table></div></section></>
}

function StockOutPage({ state, products, activeStore, storeName, onRecord }: { state: InventoryState; products: UiProduct[]; activeStore: string; storeName: string; onRecord: () => void }) {
  const history = state.activity.filter((item) => item.type === 'STOCK_OUT' && item.source === storeName)
  return <><div className="stockout-intro"><div className="stockout-intro-icon"><TrendingDown size={20} /></div><div><b>Stock out is recorded against {storeName}</b><p>Your assigned store is linked to your account. You can’t choose or change another location.</p></div><button className="button button-primary" onClick={onRecord}><Plus size={16} /> New stock out</button></div><div className="stockout-product-grid">{products.map((product) => <section className="panel stockout-product" key={product.id}><span className="product-avatar">{product.id === 'chana' ? 'च' : 'म'}</span><div><small>{product.sku}</small><h3>{product.name}</h3><span>Available at {storeName}</span></div><b>{state.stores[activeStore]?.[product.id] ?? 0} <small>kg</small></b></section>)}</div><section className="panel"><div className="panel-heading"><div><h2>Recent stock-out records</h2><p>Sales and outgoing quantity from your store</p></div><span className="today-pill"><span /> {history.length} RECORDS</span></div><ActivityList activity={history} /></section></>
}

function MorePage({ role, storeName, activity, onSignOut }: { role: Role; storeName: string; activity: Activity[]; onSignOut: () => void }) {
  return <><section className="panel more-banner"><div className="more-banner-icon"><ShieldCheck size={22} /></div><div><span className="eyebrow">{role === 'admin' ? 'ADMINISTRATOR' : 'STORE USER'}</span><h2>{role === 'admin' ? 'Workspace activity history' : `${storeName} activity history`}</h2><p>{role === 'admin' ? 'Every inventory movement across all locations, recorded in one ledger.' : 'You can see movements involving your assigned store only.'}</p></div></section><section className="panel history-panel"><div className="panel-heading"><div><h2>Transaction ledger</h2><p>{activity.length} most recent inventory movements</p></div><button className="button button-secondary small"><Search size={14} /> Filter history</button></div><ActivityList activity={activity} /></section><div className="more-settings"><button><Settings size={17} /><span><b>Workspace settings</b><small>Preferences and profile details</small></span><ChevronRight size={16} /></button><button><CircleHelp size={17} /><span><b>Help & support</b><small>Guides for your inventory workflow</small></span><ChevronRight size={16} /></button><button onClick={onSignOut}><LogOut size={17} /><span><b>Sign out</b><small>End your current session</small></span><ChevronRight size={16} /></button></div></>
}

function CatalogModal({ type, submitting, onClose, onSubmit }: { type: 'new-store' | 'new-product'; submitting: boolean; onClose: () => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void | Promise<void> }) {
  const isStore = type === 'new-store'
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose() }}><section className="modal-card catalog-modal" role="dialog" aria-modal="true" aria-labelledby="catalog-modal-title"><div className="modal-heading"><div><span className="eyebrow">ADMIN CATALOG</span><h2 id="catalog-modal-title">{isStore ? 'Create a store' : 'Add a product'}</h2><p>{isStore ? 'Add an active location to your inventory network.' : 'Add an active product to your catalog. You can receive stock after saving.'}</p></div><button className="modal-close" onClick={onClose} disabled={submitting} aria-label="Close dialog">×</button></div><form onSubmit={onSubmit}><div className="form-grid"><label className="field full"><span>{isStore ? 'Store name' : 'Product name'} <i>*</i></span><input name="name" required maxLength={100} autoFocus placeholder={isStore ? 'e.g. Mahabaleshwar Main Store' : 'e.g. Salted Chana'} /></label>{isStore ? <label className="field full"><span>Location <small>OPTIONAL</small></span><input name="location" maxLength={160} placeholder="City, region" /></label> : <><label className="field full"><span>SKU <i>*</i></span><input name="sku" required maxLength={40} pattern="[A-Za-z0-9._-]+" title="Use letters, numbers, dots, underscores or hyphens." placeholder="e.g. SMC-003" /><small className="field-hint">Must be unique. Letters, numbers, dots, underscores and hyphens only.</small></label><div className="availability-banner"><span><Boxes size={16} /> Unit</span><b>kg</b></div></>}</div><div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose} disabled={submitting}>Cancel</button><button type="submit" className="button button-primary" disabled={submitting}>{submitting ? 'Saving…' : <><Plus size={15} /> Create {isStore ? 'store' : 'product'}</>}</button></div></form></section></div>
}

function MovementModal({ type, role, state, products, stores, activeStore, stockFor, submitting, onClose, onSubmit }: { type: Modal; role: Role; state: InventoryState; products: UiProduct[]; stores: InventoryStore[]; activeStore: string; stockFor: (storeId: string, productId: string) => number; submitting: boolean; onClose: () => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void | Promise<void> }) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [source, setSource] = useState(type === 'transfer' ? 'godown' : stores[0]?.id ?? '')
  const [destinationId, setDestinationId] = useState(stores[0]?.id ?? '')
  const [stockOutStore, setStockOutStore] = useState(activeStore || stores[0]?.id || '')
  const [product, setProduct] = useState(products[0]?.id ?? '')
  const title = type === 'stockout' ? 'Record stock out' : type === 'transfer' ? 'Transfer between stores' : type === 'stockin' ? 'Add godown stock' : 'Transfer from godown'
  const currentSource = type === 'transfer' ? source : type === 'stockout' && role === 'admin' ? stockOutStore : activeStore
  const isGodownSource = type === 'godown' || (type === 'transfer' && source === 'godown')
  const available = isGodownSource || type === 'stockin' ? state.godown[product] ?? 0 : stockFor(currentSource, product)
  const destinationStore = stores.find((store) => store.id === destinationId && (isGodownSource || store.id !== source)) ?? stores.find((store) => isGodownSource || store.id !== source)
  const destination = type === 'transfer' ? destinationStore?.name : undefined
  const currentDate = new Date().toISOString().slice(0, 16)
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose() }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><span className="eyebrow">INVENTORY MOVEMENT</span><h2 id="modal-title">{type === 'transfer' ? 'Transfer stock' : title}</h2><p>{type === 'transfer' ? 'Choose Main Godown or a store as the source. All movements are recorded in the ledger.' : type === 'stockout' ? 'Quantity is deducted from the selected store.' : 'Move stock from the main godown to a store.'}</p></div><button className="modal-close" onClick={onClose} disabled={submitting} aria-label="Close dialog">×</button></div><form data-request-id={requestId} onSubmit={onSubmit}><div className="form-grid">
    {type === 'transfer' && <><label className="field"><span>Source location <i>*</i></span><select name="source" value={source} onChange={(event) => { const nextSource = event.target.value; setSource(nextSource); setDestinationId(stores.find((store) => nextSource === 'godown' || store.id !== nextSource)?.id ?? '') }} required><option value="godown">Main Godown</option>{stores.map((store) => <option value={store.id} key={store.id}>{store.name}</option>)}</select></label><label className="field"><span>Destination store <i>*</i></span><select name="destination" value={destinationStore?.id ?? ''} onChange={(event) => setDestinationId(event.target.value)} required>{stores.filter((store) => isGodownSource || store.id !== source).map((store) => <option value={store.id} key={store.id}>{store.name}</option>)}</select></label></>}
    {(type === 'godown' || (type === 'stockout' && role === 'admin')) && <label className="field full"><span>{type === 'godown' ? 'Destination store' : 'Store'} <i>*</i></span><select name="store" value={type === 'stockout' ? stockOutStore : activeStore || stores[0]?.id} onChange={(event) => { if (type === 'stockout') setStockOutStore(event.target.value) }} required>{stores.map((store) => <option value={store.id} key={store.id}>{store.name}</option>)}</select></label>}
    {type === 'stockout' && role === 'store' && <div className="assigned-store"><StoreIcon size={16} /><span>Assigned store</span><b>{stores.find((store) => store.id === activeStore)?.name}</b><input type="hidden" name="store" value={activeStore} /></div>}
    <label className="field full"><span>Product <i>*</i></span><select name="product" value={product} onChange={(event) => setProduct(event.target.value)} required>{products.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.sku}</option>)}</select></label>
    <div className="availability-banner"><span><Boxes size={16} /> {isGodownSource || type === 'stockin' ? 'Available in Main Godown' : `Available at ${type === 'transfer' ? stores.find((store) => store.id === source)?.name : stores.find((store) => store.id === activeStore)?.name}`}</span><b>{available} kg</b></div>
    {type === 'transfer' && destinationStore && <div className="availability-banner destination"><span><StoreIcon size={16} /> Destination · {destination}</span><b>{stockFor(destinationStore.id, product)} kg</b></div>}
    <label className="field"><span>Quantity (kg) <i>*</i></span><input name="quantity" type="number" min="0.001" step="0.001" max={type === 'stockin' ? undefined : available} placeholder="0.00" required /></label><label className="field"><span>{type === 'transfer' ? 'Transfer date' : type === 'stockout' ? 'Date and time' : 'Movement date'} <i>*</i></span><input name="date" type="datetime-local" defaultValue={currentDate} required /></label>
    <label className="field full"><span>Reference <small>OPTIONAL</small></span><input name="reference" placeholder={type === 'stockout' ? 'Customer name or receipt number' : 'e.g. TR-2085'} /></label><label className="field full"><span>Notes <small>OPTIONAL</small></span><textarea name="notes" rows={2} placeholder="Add details for the activity ledger..." /></label>
    {type === 'transfer' && <div className="transfer-summary"><span>Transfer summary</span><p><b>{isGodownSource ? 'Main Godown' : stores.find((store) => store.id === source)?.name}</b><ArrowLeftRight size={15} /><b>{destination}</b><span>·</span>{products.find((item) => item.id === product)?.name}</p><small>{isGodownSource ? 'Godown stock will decrease by the transfer quantity.' : 'Combined store stock remains unchanged.'}</small></div>}
    </div><div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose} disabled={submitting}>Cancel</button><button type="submit" className="button button-primary" disabled={submitting || !products.length || ((type === 'godown' || type === 'stockout') && !stores.length) || (type === 'transfer' && (!destinationStore || (!isGodownSource && stores.length < 2)))}>{submitting ? 'Saving…' : type === 'transfer' ? <><ArrowLeftRight size={15} /> Confirm transfer</> : type === 'stockout' ? <><TrendingDown size={15} /> Record stock out</> : type === 'stockin' ? <><Plus size={15} /> Add to godown</> : <><ArrowDownLeft size={15} /> Transfer stock</>}</button></div></form></section></div>
}

export default App
