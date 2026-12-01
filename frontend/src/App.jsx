import { useEffect, useState } from 'react'
import './App.css'

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

// Vadovo ataskaitos (ClickHouse, rezultatai cache'uojami Redis 10 min.)
const REPORTS = [
  { key: 'revenue', label: 'Pajamos pagal filialą (mėnesiais)', path: '/reports/revenue', extra: '&granularity=month' },
  { key: 'escape-rate', label: 'Pabėgimo procentas pagal kambarį', path: '/reports/escape-rate' },
  { key: 'hints', label: 'Užuominų naudojimas', path: '/reports/hints' },
  { key: 'funnel', label: 'Konversijos piltuvėlis', path: '/reports/funnel' },
  { key: 'loyalty', label: 'Klientų lojalumas', path: '/reports/loyalty' },
  { key: 'age-groups', label: 'Aktyvumas pagal amžiaus grupes', path: '/reports/age-groups' },
  { key: 'searches', label: 'Populiariausios paieškos', path: '/reports/searches' },
]

const REPORT_COLUMNS = {
  period: 'Laikotarpis', locationId: 'Filialas', revenue: 'Pajamos, €', bookings: 'Rezervacijos',
  room: 'Kambarys', games: 'Žaidimai', escapes: 'Pabėgo', escapePct: 'Pabėgimo %',
  avgEscapeMin: 'Vid. laikas, min', avgHints: 'Vid. užuominų', hintId: 'Užuomina',
  used: 'Panaudota kartų', avgMinute: 'Vid. minutė', step: 'Žingsnis', users: 'Vartotojai',
  pctOfFirst: '% nuo pirmo žingsnio', bucket: 'Rezervavo kartų', customers: 'Klientai',
  ageGroup: 'Amžiaus grupė', q: 'Paieškos frazė', searches: 'Paieškų', zeroResults: 'Be rezultatų',
  avgResults: 'Vid. rezultatų',
}

function App() {
  const [page, setPage] = useState('rooms')
  const [rooms, setRooms] = useState([])
  const [bookings, setBookings] = useState([])
  const [allBookings, setAllBookings] = useState([])
  const [selectedRoom, setSelectedRoom] = useState(null)
  const [availability, setAvailability] = useState([])
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'))
  const [players, setPlayers] = useState(2)
  const [theme, setTheme] = useState('')
  const [cityFilter, setCityFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [token, setToken] = useState(localStorage.getItem('token') || '')
  const [userRole, setUserRole] = useState(localStorage.getItem('role') || 'player')
  const [email, setEmail] = useState('zaidejas@uzrakinti.lt')
  const [password, setPassword] = useState('demo123')
  const [message, setMessage] = useState('')
  const [authMode, setAuthMode] = useState('login') // 'login' | 'register'
  const [registerForm, setRegisterForm] = useState({
    firstName: '', lastName: '', birthYear: '', email: '', password: '', password2: '',
  })
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [successBooking, setSuccessBooking] = useState(null)
  
  // „Be užuominų“ lygos būsena
  const [leaderboardData, setLeaderboardData] = useState([])
  const [leaderboardMode, setLeaderboardMode] = useState('all') // 'all' | 'nohints'

  // Game Master / Vedėjo būsenos
  const [todayGames, setTodayGames] = useState([])
  const [activeGame, setActiveGame] = useState(null)
  const [gameDetails, setGameDetails] = useState(null)

  // Administratoriaus valdymas
  const [adminTab, setAdminTab] = useState('bookings')
  const [locations, setLocations] = useState([])
  const [showRoomForm, setShowRoomForm] = useState(false)
  const [editingRoom, setEditingRoom] = useState(null)
  const [hintsLoaded, setHintsLoaded] = useState(true) // redaguojant – ar pavyko gauti esamas užuominas
  const [adminRooms, setAdminRooms] = useState([])

  // Nuolaidos kodas ir dovanų kuponas rezervacijoje
  const [promoCode, setPromoCode] = useState('')
  const [promoInfo, setPromoInfo] = useState(null) // { code, discountPct }
  const [voucherCode, setVoucherCode] = useState('')
  const [voucherInfo, setVoucherInfo] = useState(null) // { code, remaining }

  // Profilis ir pasiekimai
  const [profile, setProfile] = useState(null)
  const [achievements, setAchievements] = useState([])

  // Atsiliepimai
  const [reviewBooking, setReviewBooking] = useState(null) // rezervacija, kuriai rašomas atsiliepimas
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewText, setReviewText] = useState('')
  const [reviewedIds, setReviewedIds] = useState([])
  const [roomReviews, setRoomReviews] = useState([])

  // Vadovo ataskaitos
  const [reportKey, setReportKey] = useState('revenue')
  const [reportFrom, setReportFrom] = useState(
    new Date(new Date().getFullYear() - 1, new Date().getMonth(), new Date().getDate()).toLocaleDateString('en-CA')
  )
  const [reportTo, setReportTo] = useState(new Date().toLocaleDateString('en-CA'))
  const [reportRows, setReportRows] = useState([])
  const [reportMs, setReportMs] = useState(null)

  // Filialų (Locations) valdymas adminui
  const [showLocationForm, setShowLocationForm] = useState(false)
  const [editingLocation, setEditingLocation] = useState(null)
  const [locationForm, setLocationForm] = useState({ name: '', city: '', address: '', lng: 25.2797, lat: 54.6872 })

  const [roomForm, setRoomForm] = useState({
    locationId: '',
    name: '',
    theme: '',
    description: '',
    difficulty: 3,
    minPlayers: 2,
    maxPlayers: 6,
    durationMin: 60,
    ageLimit: 12,
    pricePerPlayer: 15,
    tags: '',
    slotTimes: '10:00, 11:30, 13:00, 14:30, 16:00, 17:30, 19:00, 20:30',
    hints: []
  })
  
  const [calendarMonth, setCalendarMonth] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  )
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(
    new Date().toLocaleDateString('sv-SE')
  )

  async function request(path, options = {}, authToken = token) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...options.headers,
      },
    })

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
      throw new Error(
        typeof data.detail === 'string'
          ? data.detail
          : 'Įvyko klaida. Bandykite dar kartą.'
      )
    }

    return data
  }

  async function loadRooms(query = '', city = '') {
    try {
      // Pilni kambarių duomenys (kaina, filialas, amžiaus riba) – iš MongoDB per /rooms
      const data = await request(city ? `/rooms?city=${encodeURIComponent(city)}` : '/rooms')
      const list = Array.isArray(data) ? data : []

      if (!query.trim()) {
        setRooms(list)
        return
      }

      // Pilno teksto paieška – ElasticSearch; iš jo imame tik ID ir rikiavimą pagal tinkamumą
      const params = new URLSearchParams({ q: query.trim() })
      if (city) params.append('city', city)
      const result = await request(`/search/rooms?${params}`)
      const byId = new Map(list.map(room => [room.id, room]))
      setRooms((result.hits || []).map(hit => byId.get(hit.id)).filter(Boolean))
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function loadAdminRooms() {
    try {
      const data = await request('/rooms')
      setAdminRooms(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error('Nepavyko užkrauti kambarių:', error)
    }
  }

  async function loadLocations() {
    try {
      const data = await request('/locations')
      setLocations(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error('Nepavyko užkrauti vietų:', error)
    }
  }

  async function loadReport() {
    const report = REPORTS.find(r => r.key === reportKey)
    if (locations.length === 0) loadLocations() // filialų pavadinimams lentelėje
    setLoading(true)
    setMessage('')
    try {
      // Laikas matuojamas, kad demo būtų matyti Redis cache: antra užklausa greitesnė
      const started = performance.now()
      const data = await request(`${report.path}?date_from=${reportFrom}&date_to=${reportTo}${report.extra || ''}`)
      setReportMs(Math.round(performance.now() - started))
      setReportRows(Array.isArray(data) ? data : [])
    } catch (error) {
      setMessage(error.message)
      setReportRows([])
    } finally {
      setLoading(false)
    }
  }

  function formatReportValue(column, value) {
    if (column === 'locationId') return locations.find(l => l.id === value)?.name || value
    if (column === 'period') return String(value).slice(0, 10)
    if (typeof value === 'number' && !Number.isInteger(value)) return value.toFixed(2)
    return value
  }

  // --- Filialų valdymas ---
  function openNewLocationForm() {
    setEditingLocation(null)
    setLocationForm({ name: '', city: '', address: '', lng: 25.2797, lat: 54.6872 })
    setShowLocationForm(true)
  }

  function openEditLocationForm(loc) {
    setEditingLocation(loc)
    setLocationForm({
      name: loc.name || '',
      city: loc.city || '',
      address: loc.address || '',
      lng: loc.geo?.coordinates?.[0] || 25.2797,
      lat: loc.geo?.coordinates?.[1] || 54.6872,
    })
    setShowLocationForm(true)
  }

  async function saveLocation(event) {
    event.preventDefault()
    try {
      const url = editingLocation
        ? `/admin/locations/${editingLocation.id}`
        : '/admin/locations'

      await request(url, {
        method: editingLocation ? 'PATCH' : 'POST',
        body: JSON.stringify(locationForm),
      })

      setShowLocationForm(false)
      setEditingLocation(null)
      await loadLocations()
      setMessage(editingLocation ? 'Filialas atnaujintas!' : 'Naujas filialas sukurtas!')
    } catch (error) {
      setMessage(error.message)
    }
  }

  // --- Lyderių lentelės: visi rezultatai arba „be užuominų“ lyga ---
  async function loadLeaderboard(mode = leaderboardMode) {
    try {
      const data = await request(mode === 'nohints' ? '/leaderboards/no-hints' : '/leaderboards/all')
      setLeaderboardData(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error('Nepavyko užkrauti lyderių lentelės:', error)
    }
  }

  // --- Game Master funkcijos ---
  async function loadTodayGames() {
    try {
      const data = await request('/games/today')
      setTodayGames(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error('Nepavyko užkrauti šiandienos žaidimų:', error)
    }
  }

  async function startGame(bookingId) {
    try {
      const res = await request('/games/start', {
        method: 'POST',
        body: JSON.stringify({ bookingId }),
      })
      setActiveGame(res.sessionId)
      await openGameDetails(res.sessionId)
      await loadTodayGames()
      setMessage('Žaidimas sėkmingai prasidėjo!')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function openGameDetails(sid) {
    try {
      const data = await request(`/games/${sid}`)
      setGameDetails(data)
      setActiveGame(sid)
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function sendHint(sid, hintId) {
    try {
      await request(`/games/${sid}/hints`, {
        method: 'POST',
        body: JSON.stringify({ hintId }),
      })
      await openGameDetails(sid)
      setMessage('Užuomina išsiųsta į kambarį!')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function finishGame(sid, escaped) {
    try {
      await request(`/games/${sid}/finish`, {
        method: 'POST',
        body: JSON.stringify({ escaped }),
      })
      setActiveGame(null)
      setGameDetails(null)
      await loadTodayGames()
      setMessage(escaped ? 'Žaidimas baigtas: komanda pabėgo! 🎉' : 'Žaidimas baigtas: laikas pasibaigė. ⏰')
    } catch (error) {
      setMessage(error.message)
    }
  }

  function openNewRoomForm() {
    setEditingRoom(null)
    setRoomForm({
      locationId: locations[0]?.id || '',
      name: '',
      theme: '',
      description: '',
      difficulty: 3,
      minPlayers: 2,
      maxPlayers: 6,
      durationMin: 60,
      ageLimit: 12,
      pricePerPlayer: 15,
      tags: '',
      slotTimes: '10:00, 11:30, 13:00, 14:30, 16:00, 17:30, 19:00, 20:30',
      hints: [{ text: '', penaltySec: 120 }],
    })
    setHintsLoaded(true)
    setShowRoomForm(true)
  }

  async function openEditRoomForm(room) {
    setEditingRoom(room)
    setRoomForm({
      locationId: room.locationId || locations[0]?.id || '',
      name: room.name || '',
      theme: room.theme || '',
      description: room.description || '',
      difficulty: room.difficulty ?? 3,
      minPlayers: room.minPlayers ?? 2,
      maxPlayers: room.maxPlayers ?? 6,
      durationMin: room.durationMin ?? 60,
      ageLimit: room.ageLimit ?? 12,
      pricePerPlayer: room.pricePerPlayer ?? 15,
      tags: (room.tags || []).join(', '),
      slotTimes: (room.slotTimes || []).join(', '),
      hints: [],
    })
    setHintsLoaded(false)
    setShowRoomForm(true)

    // GET /rooms užuominų negrąžina (jos slaptos žaidėjams) – pilną kambarį imam iš admin endpoint'o
    try {
      const full = await request(`/admin/rooms/${room.id}`)
      setRoomForm(prev => ({
        ...prev,
        hints: (full.hints || []).map(h => ({ text: h.text, penaltySec: h.penaltySec ?? 120 })),
      }))
      setHintsLoaded(true)
    } catch (error) {
      setMessage('Nepavyko gauti kambario užuominų: ' + error.message)
    }
  }

  function updateHint(index, field, value) {
    setRoomForm(prev => ({
      ...prev,
      hints: prev.hints.map((h, i) => (i === index ? { ...h, [field]: value } : h)),
    }))
  }

  function addHint() {
    setRoomForm(prev => ({ ...prev, hints: [...prev.hints, { text: '', penaltySec: 120 }] }))
  }

  function removeHint(index) {
    setRoomForm(prev => ({ ...prev, hints: prev.hints.filter((_, i) => i !== index) }))
  }

  function moveHint(index, delta) {
    setRoomForm(prev => {
      const hints = [...prev.hints]
      const target = index + delta
      if (target < 0 || target >= hints.length) return prev
      ;[hints[index], hints[target]] = [hints[target], hints[index]]
      return { ...prev, hints }
    })
  }

  async function saveRoom(event) {
    event.preventDefault()

    let locId = roomForm.locationId || locations[0]?.id
    if (!locId) {
      try {
        const locs = await request('/locations')
        if (Array.isArray(locs) && locs.length > 0) {
          locId = locs[0].id
        }
      } catch {
        // filialų nepavyko gauti – backend grąžins aiškią klaidą
      }
    }

    const data = {
      ...roomForm,
      locationId: locId,
      difficulty: Number(roomForm.difficulty),
      minPlayers: Number(roomForm.minPlayers),
      maxPlayers: Number(roomForm.maxPlayers),
      durationMin: Number(roomForm.durationMin),
      ageLimit: Number(roomForm.ageLimit),
      pricePerPlayer: Number(roomForm.pricePerPlayer),
      tags: roomForm.tags.split(',').map(x => x.trim()).filter(Boolean),
      slotTimes: roomForm.slotTimes.split(',').map(x => x.trim()).filter(Boolean),
    }

    // Užuominos: tuščias praleidžiam, eilės numeris = vieta sąraše (backend'as sukuria hintId = h{order})
    data.hints = roomForm.hints
      .filter(h => h.text.trim())
      .map((h, i) => ({ order: i + 1, text: h.text.trim(), penaltySec: Number(h.penaltySec) || 120 }))
    // Jei redaguojant esamų užuominų gauti nepavyko – jų nesiunčiam, kitaip PATCH jas ištrintų
    if (editingRoom && !hintsLoaded) delete data.hints

    if (!data.name.trim()) {
      setMessage('Įrašykite kambario pavadinimą.')
      return
    }

    if (data.minPlayers > data.maxPlayers) {
      setMessage('Minimalus žaidėjų skaičius negali būti didesnis už maksimalų.')
      return
    }

    try {
      const url = editingRoom
        ? `/admin/rooms/${editingRoom.id}`
        : '/admin/rooms'

      await request(url, {
        method: editingRoom ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      })

      setShowRoomForm(false)
      setEditingRoom(null)
      await loadAdminRooms()
      await loadRooms(searchQuery, cityFilter)
      setMessage(editingRoom ? 'Kambarys sėkmingai atnaujintas!' : 'Naujas kambarys pridėtas!')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function deactivateRoom(room) {
    if (!window.confirm(`Ar tikrai norite išjungti kambarį „${room.name}“?`)) {
      return
    }

    try {
      await request(`/admin/rooms/${room.id}`, { method: 'DELETE' })
      await loadAdminRooms()
      await loadRooms(searchQuery, cityFilter)
      setMessage('Kambarys sėkmingai išjungtas.')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function loadBookings() {
    if (!token) return

    setRefreshing(true)
    try {
      let data = []
      try {
        const endpoint = userRole === 'admin' ? '/bookings/all' : '/bookings/mine'
        data = await request(endpoint)
      } catch (error) {
        setMessage('Serverio klaida gaunant rezervacijas: ' + error.message)
      }

      const list = Array.isArray(data) ? data : []
      if (userRole === 'admin') {
        setAllBookings(list)
      } else {
        setBookings(list)
      }
    } catch (error) {
      setMessage(error.message)
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    loadLocations()
  }, [])

  // Paieška: laukiam 300 ms po paskutinio klavišo, kad ES ir ClickHouse
  // negautų atskiros užklausos kiekvienai raidei
  useEffect(() => {
    const timer = setTimeout(() => loadRooms(searchQuery, cityFilter), 300)
    return () => clearTimeout(timer)
  }, [searchQuery, cityFilter])

  // Rezervacijos kraunamos pasikeitus token'ui ar rolei (prisijungus, perkrovus puslapį)
  useEffect(() => {
    if (!token) return
    if (userRole === 'gameMaster') loadTodayGames()
    else loadBookings() // admin → /bookings/all, kiti → /bookings/mine
  }, [token, userRole])

  useEffect(() => {
    if (page === 'admin' && token) {
      loadAdminRooms()
      loadLocations()
    }
    if (page === 'gamemaster' && token) {
      loadTodayGames()
    }
    if (page === 'leaderboards') {
      loadLeaderboard(leaderboardMode)
    }
  }, [page, token, leaderboardMode])

  // Automatinis žaidimo laiko skaičiavimas vedėjo panelei
  useEffect(() => {
    let timer = null
    if (activeGame && gameDetails && gameDetails.live?.status === 'running') {
      timer = setInterval(() => {
        setGameDetails(prev => {
          if (!prev || !prev.live) return prev
          return {
            ...prev,
            live: {
              ...prev.live,
              elapsedSec: prev.live.elapsedSec + 1
            }
          }
        })
      }, 1000)
    }
    return () => clearInterval(timer)
  }, [activeGame, gameDetails?.live?.status])

  // Bendras prisijungimas: naudojamas ir prisijungimo formoje, ir iškart po registracijos
  async function signIn(loginEmail, loginPassword) {
    const data = await request(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      },
      ''
    )
    return data
  }

  async function register(event) {
    event.preventDefault()
    const f = registerForm
    if (f.password.length < 6) {
      setMessage('Slaptažodis turi būti bent 6 simbolių.')
      return
    }
    if (f.password !== f.password2) {
      setMessage('Slaptažodžiai nesutampa.')
      return
    }
    setLoading(true)
    setMessage('')
    try {
      // POST /auth/register – unikalus indeksas ant email neleidžia dviejų paskyrų tuo pačiu paštu (409)
      await request(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            firstName: f.firstName.trim(),
            lastName: f.lastName.trim(),
            birthYear: Number(f.birthYear),
            email: f.email.trim(),
            password: f.password,
          }),
        },
        ''
      )
      setEmail(f.email.trim())
      setPassword(f.password)
      await finishLogin(await signIn(f.email.trim(), f.password))
      setRegisterForm({ firstName: '', lastName: '', birthYear: '', email: '', password: '', password2: '' })
      setAuthMode('login')
      setMessage(`Paskyra sukurta. Sveiki, ${f.firstName.trim()}!`)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  async function login(event) {
    event.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      const data = await signIn(email, password)
      await finishLogin(data)
      setMessage(`Sveiki, ${data.user?.firstName || 'prisijungę'}!`)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  async function finishLogin(data) {
    localStorage.setItem('token', data.token)
    setToken(data.token)
    // Rolę visada grąžina backend'as (player, gameMaster, manager, admin)
    const type = data.user.type
    setUserRole(type)
    localStorage.setItem('role', type)
    // Rezervacijas užkraus useEffect([token, userRole]) – čia token'as dar senas
    if (type === 'admin') {
      setPage('admin')
    } else if (type === 'gameMaster') {
      setPage('gamemaster')
    } else if (type === 'manager') {
      setPage('reports')
    } else {
      setPage('bookings')
    }
  }


  async function logout() {
    try {
      if (token) {
        await request('/auth/logout', { method: 'POST' })
      }
    } catch {
      // Ignoruojame
    }

    localStorage.removeItem('token')
    localStorage.removeItem('role')
    setToken('')
    setUserRole('player')
    setBookings([])
    setAllBookings([])
    setTodayGames([])
    setActiveGame(null)
    setGameDetails(null)
    setPage('rooms')
    setMessage('Sėkmingai atsijungėte.')
  }

  async function openRoom(room) {
    setSelectedRoom(room)
    setPlayers(room.minPlayers || 2)
    setSelectedSlot(null)
    setAvailability([])
    setMessage('')
    setSuccessBooking(null)
    setPromoCode('')
    setPromoInfo(null)
    setVoucherCode('')
    setVoucherInfo(null)
    loadRoomReviews(room.id)
    await loadAvailability(room, date)
  }

  async function loadAvailability(room, selectedDate) {
    try {
      const data = await request(
        `/rooms/${room.id}/availability?day=${selectedDate}`
      )
      setAvailability(Array.isArray(data) ? data : [])
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function changeDate(value) {
    setDate(value)
    setSelectedSlot(null)

    if (selectedRoom) {
      await loadAvailability(selectedRoom, value)
    }
  }

  async function makeBooking() {
    if (!token) {
      setMessage('Norėdami rezervuoti, pirmiausia prisijunkite.')
      setPage('login')
      return
    }

    if (!selectedRoom || !selectedSlot) {
      setMessage('Pirmiausia pasirinkite kambarį ir laisvą laiką.')
      return
    }

    const playerCount = Number(players)

    if (
      !Number.isInteger(playerCount) ||
      playerCount < selectedRoom.minPlayers ||
      playerCount > selectedRoom.maxPlayers
    ) {
      setMessage(
        `Šiam kambariui reikia ${selectedRoom.minPlayers}–${selectedRoom.maxPlayers} žaidėjų.`
      )
      return
    }

    setLoading(true)
    setMessage('')

    try {
      await request('/bookings/hold', {
        method: 'POST',
        body: JSON.stringify({
          roomId: selectedRoom.id,
          startAt: selectedSlot,
          playersCount: playerCount,
        }),
      })

      const result = await request('/bookings/confirm', {
        method: 'POST',
        body: JSON.stringify({
          roomId: selectedRoom.id,
          startAt: selectedSlot,
          promoCode: promoInfo ? promoInfo.code : null,
          voucherCode: voucherInfo ? voucherInfo.code : null,
        }),
      })

      setSuccessBooking({
        roomName: selectedRoom.name,
        startAt: selectedSlot,
        players: playerCount,
        basePrice: result.basePrice,
        totalPrice: result.totalPrice,
        paidByVoucher: result.paidByVoucher,
        toPayByCard: result.toPayByCard,
      })

      setSelectedSlot(null)
      setPromoCode('')
      setPromoInfo(null)
      setVoucherCode('')
      setVoucherInfo(null)
      await loadBookings()
      await loadAvailability(selectedRoom, date)
    } catch (error) {
      setMessage(error.message)
      await loadAvailability(selectedRoom, date)
    } finally {
      setLoading(false)
    }
  }

  // --- Nuolaidos kodas ir kuponas ---
  async function checkPromo() {
    setPromoInfo(null)
    if (!promoCode.trim()) return
    try {
      const data = await request('/promo/validate', {
        method: 'POST',
        body: JSON.stringify({ code: promoCode.trim() }),
      })
      setPromoInfo(data)
      setMessage('')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function checkVoucher() {
    setVoucherInfo(null)
    if (!voucherCode.trim()) return
    try {
      const data = await request(`/vouchers/${encodeURIComponent(voucherCode.trim())}`)
      if (data.expired) {
        setMessage('Kupono galiojimas pasibaigęs.')
        return
      }
      setVoucherInfo(data)
      setMessage('')
    } catch (error) {
      setMessage(error.message)
    }
  }

  // Kaina su nuolaida ir kuponu (tik rodymui – galutinę kainą apskaičiuoja backend'as)
  function estimatePrice() {
    let price = Number(selectedRoom?.pricePerPlayer || 0) * Number(players)
    if (promoInfo) price = price * (100 - promoInfo.discountPct) / 100
    const byVoucher = voucherInfo ? Math.min(Number(voucherInfo.remaining), price) : 0
    return { price, byVoucher, toPay: price - byVoucher }
  }

  // --- Profilis ---
  async function loadProfile() {
    try {
      const [p, a] = await Promise.all([request('/me/profile'), request('/me/achievements')])
      setProfile(p)
      setAchievements(Array.isArray(a) ? a : [])
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function downloadMyData() {
    try {
      const response = await fetch(`${API}/me/export`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) throw new Error('Nepavyko atsisiųsti duomenų.')
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'uzrakinti-mano-duomenys.json'
      a.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setMessage(error.message)
    }
  }

  // --- Atsiliepimai ---
  async function loadRoomReviews(roomId) {
    try {
      const data = await request(`/rooms/${roomId}/reviews?limit=10`)
      setRoomReviews(Array.isArray(data) ? data : [])
    } catch {
      setRoomReviews([])
    }
  }

  async function submitReview(event) {
    event.preventDefault()
    try {
      await request('/reviews', {
        method: 'POST',
        body: JSON.stringify({ bookingId: reviewBooking.id, rating: reviewRating, text: reviewText }),
      })
      setMessage('Ačiū! Atsiliepimas išsaugotas.')
      setReviewedIds(ids => [...ids, reviewBooking.id])
      setReviewBooking(null)
      setReviewText('')
      setReviewRating(5)
    } catch (error) {
      // 409 – jau rašyta: pažymime, kad mygtukas nebebūtų rodomas
      if (error.message.includes('jau parašėte')) setReviewedIds(ids => [...ids, reviewBooking.id])
      setMessage(error.message)
    }
  }

  async function cancelBooking(id) {
    if (!window.confirm('Ar tikrai norite atšaukti rezervaciją?')) return

    try {
      await request(`/bookings/${id}/cancel`, { method: 'POST' })
      setMessage('Rezervacija sėkmingai atšaukta.')
      await loadBookings()
    } catch (error) {
      setMessage(error.message)
    }
  }

  const themeTranslations = {
    Horror: 'Siaubo',
    Adventure: 'Nuotykių',
    Mystery: 'Paslapčių',
    Fantasy: 'Fantastika',
    SciFi: 'Mokslinės fantastikos',
    'Science Fiction': 'Mokslinės fantastikos',
    history: 'Istorinis',
    detective: 'Detektyvas',
    Prison: 'Kalėjimo',
    Thriller: 'Trileris',
    Alchemist: 'Alchemijos',
    Bank: 'Banko',
    Heist: 'Apiplėšimo',
    fantasy: 'Fantastika',
    heist: 'Apiplėšimas',
    horror: 'Siaubas',
    adventure: 'Nuotykiai',
    mystery: 'Paslapčių',
    "sci-fi": 'Mokslinė fantastika',
  }

  function translateTheme(theme) {
    if (!theme) return 'Nuotykis'
    const cleanTheme = theme.trim()
    return themeTranslations[cleanTheme] || themeTranslations[cleanTheme.toLowerCase()] || cleanTheme
  }

  const themes = [...new Set(rooms.map(room => room.theme).filter(Boolean))]

  const filteredRooms = rooms.filter(
    room => !theme || room.theme === theme || translateTheme(room.theme) === theme
  )

  function roomName(roomId) {
    const id = typeof roomId === 'object' ? roomId?.toString() : roomId
    return rooms.find(room => room.id === id)?.name || id
  }

  function getLocationName(locationId) {
    const loc = locations.find(l => l.id === locationId)
    return loc ? `${loc.name} (${loc.city}, ${loc.address})` : ''
  }

  function formatDate(value) {
    return new Date(`${value}T00:00:00`).toLocaleDateString('lt-LT')
  }

  function formatTime(value) {
    return new Date(value).toLocaleTimeString('lt-LT', {
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  function displayAgeLimit(room) {
    return room?.ageLimit ?? 12
  }

  function roomImage(room) {
    const name = (room.name || '').toLowerCase()

    const specificRooms = [
      {
        match: ['alchemiko laboratorija', 'alchemik'],
        url: '/rooms/alchemikas.jpg',
      },
      {
        match: ['burtininko bokštas'],
        url: '/rooms/burtininko-bokstas.jpg',
      },
      {
        match: ['laiko mašina'],
        url: '/rooms/laiko-masina.jpg',
      },
      {
        match: ['banko apiplėšimas'],
        url: '/rooms/bankas.jpg',
      },
      {
        match: ['dingęs rankraštis'],
        url: '/rooms/rankrastis.jpg',
      },
      {
        match: ['faraono kapas'],
        url: '/rooms/faraonas.jpg',
      },
      {
        match: ['kosminė stotis gaia'],
        url: '/rooms/kosmine-stotis.jpg',
      },
      {
        match: ['piratų lobis'],
        url: '/rooms/piratai.jpg',
      },
      {
        match: ['siaubo ligoninė'],
        url: '/rooms/ligonine.jpg',
      },
      {
        match: ['sovietinis bunkeris'],
        url: '/rooms/bunkeris.jpg',
      },
      {
        match: ['zombių laboratorija'],
        url: '/rooms/zombiai.jpg',
      },
      {
        match: ['šerloko kabinetas'],
        url: '/rooms/serlokas.jpg',
      },
    ]

    const found = specificRooms.find(item =>
      item.match.some(word => name.includes(word))
    )

    if (found) return found.url

    // kambariams be savo nuotraukos (pvz., naujai sukurtiems per admin panelę)
    return '/rooms/numatytasis.jpg'
  }

  const calendarYear = calendarMonth.getFullYear()
  const calendarMonthIndex = calendarMonth.getMonth()

  const firstWeekday = (
    new Date(calendarYear, calendarMonthIndex, 1).getDay() + 6
  ) % 7

  const calendarCells = Array.from({ length: 42 }, (_, i) =>
    new Date(calendarYear, calendarMonthIndex, i - firstWeekday + 1)
  )

  function dateKey(dateInput) {
    if (!dateInput) return ''
    const d = new Date(dateInput)
    if (isNaN(d.getTime())) return ''
    
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const selectedDayBookings = allBookings.filter(
    booking => dateKey(booking.startAt) === selectedCalendarDay && booking.status === 'confirmed'
  )

  const monthName = calendarMonth.toLocaleDateString('lt-LT', {
    month: 'long',
    year: 'numeric'
  })

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">🔐</span>
          <div>
            <h2>UŽRAKINTI</h2>
            <small>Pabėgimo kambarių sistema</small>
          </div>
        </div>

        <nav>
          {userRole !== 'admin' && userRole !== 'gameMaster' && (
            <button
              className={page === 'rooms' ? 'nav-button active' : 'nav-button'}
              onClick={() => {
                setPage('rooms')
                setSelectedRoom(null)
                setSelectedSlot(null)
              }}
            >
              <span>🚪</span> Kambariai
            </button>
          )}

          {userRole === 'admin' && (
            <button
              className={page === 'admin' ? 'nav-button active' : 'nav-button'}
              onClick={() => setPage('admin')}
            >
              <span>⚙️</span> Valdymo skydas
            </button>
          )}

          {userRole === 'gameMaster' && (
            <button
              className={page === 'gamemaster' ? 'nav-button active' : 'nav-button'}
              onClick={() => setPage('gamemaster')}
            >
              <span>🎮</span> Vedėjo panelė
            </button>
          )}

          {userRole !== 'admin' && userRole !== 'gameMaster' && (
            <button
              className={page === 'bookings' ? 'nav-button active' : 'nav-button'}
              onClick={() => setPage('bookings')}
            >
              <span>📅</span> Rezervacijos
            </button>
          )}

          {token && userRole === 'player' && (
            <button
              className={page === 'profile' ? 'nav-button active' : 'nav-button'}
              onClick={() => {
                setPage('profile')
                loadProfile()
              }}
            >
              <span>👤</span> Profilis
            </button>
          )}

          {(userRole === 'manager' || userRole === 'admin') && (
            <button
              className={page === 'reports' ? 'nav-button active' : 'nav-button'}
              onClick={() => {
                setPage('reports')
                loadLocations()
              }}
            >
              <span>📊</span> Ataskaitos
            </button>
          )}

          <button
            className={page === 'leaderboards' ? 'nav-button active' : 'nav-button'}
            onClick={() => setPage('leaderboards')}
          >
            <span>🏆</span> Geriausi rezultatai
          </button>

          {!token && (
            <button
              className={page === 'login' ? 'nav-button active' : 'nav-button'}
              onClick={() => setPage('login')}
            >
              <span>🔑</span> Prisijungti / Registruotis
            </button>
          )}
        </nav>

        <div className="sidebar-bottom">
          {token ? (
            <>
              <p className="logged-in">● Prisijungta ({userRole === 'admin' ? 'Admin' : userRole === 'gameMaster' ? 'Vedėjas' : userRole === 'manager' ? 'Vadovas' : 'Žaidėjas'})</p>
              <button className="logout-button" onClick={logout}>
                Atsijungti
              </button>
            </>
          ) : (
            <p className="login-hint">
              Prisijunkite, kad galėtumėte rezervuoti.
            </p>
          )}
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <p className="eyebrow">PABĖGIMO KAMBARIŲ TINKLAS</p>
            <h1>
              {page === 'rooms' && 'Kambariai'}
              {page === 'bookings' && 'Rezervacijos'}
              {page === 'admin' && 'Valdymo skydas'}
              {page === 'gamemaster' && 'Vedėjo panelė'}
              {page === 'leaderboards' && 'Geriausi rezultatai'}
              {page === 'reports' && 'Ataskaitos'}
              {page === 'profile' && 'Mano profilis'}
              {page === 'login' && (authMode === 'register' ? 'Registracija' : 'Prisijungimas')}
            </h1>
          </div>
          <div className="topbar-status">
            <span className="status-dot" />
            Sistema veikia
          </div>
        </header>

        {message && (
          <div className="message">
            <span>{message}</span>
            <button
              aria-label="Uždaryti pranešimą"
              onClick={() => setMessage('')}
            >
              ×
            </button>
          </div>
        )}

        {page === 'login' && !token && authMode === 'register' && (
          <section>
            <div className="login-card">
              <div className="login-icon">📝</div>
              <h2>Registracija</h2>
              <p>Susikurkite žaidėjo paskyrą ir rezervuokite kambarius.</p>
              <form onSubmit={register}>
                <label htmlFor="reg-first">Vardas</label>
                <input
                  id="reg-first"
                  value={registerForm.firstName}
                  onChange={event => setRegisterForm({ ...registerForm, firstName: event.target.value })}
                  required
                />
                <label htmlFor="reg-last">Pavardė</label>
                <input
                  id="reg-last"
                  value={registerForm.lastName}
                  onChange={event => setRegisterForm({ ...registerForm, lastName: event.target.value })}
                  required
                />
                <label htmlFor="reg-year">Gimimo metai</label>
                <input
                  id="reg-year"
                  type="number"
                  min="1900"
                  max={new Date().getFullYear()}
                  value={registerForm.birthYear}
                  onChange={event => setRegisterForm({ ...registerForm, birthYear: event.target.value })}
                  required
                />
                <label htmlFor="reg-email">El. paštas</label>
                <input
                  id="reg-email"
                  type="email"
                  value={registerForm.email}
                  onChange={event => setRegisterForm({ ...registerForm, email: event.target.value })}
                  required
                />
                <label htmlFor="reg-pass">Slaptažodis (bent 6 simboliai)</label>
                <input
                  id="reg-pass"
                  type="password"
                  minLength={6}
                  value={registerForm.password}
                  onChange={event => setRegisterForm({ ...registerForm, password: event.target.value })}
                  required
                />
                <label htmlFor="reg-pass2">Pakartokite slaptažodį</label>
                <input
                  id="reg-pass2"
                  type="password"
                  value={registerForm.password2}
                  onChange={event => setRegisterForm({ ...registerForm, password2: event.target.value })}
                  required
                />
                <button className="primary-button full-button" disabled={loading}>
                  {loading ? 'Kuriama paskyra...' : 'Registruotis'}
                </button>
              </form>
              <button
                type="button"
                className="link-button"
                onClick={() => { setAuthMode('login'); setMessage('') }}
              >
                Jau turite paskyrą? Prisijunkite
              </button>
            </div>
          </section>
        )}

        {page === 'login' && !token && authMode === 'login' && (
          <section>
            <div className="login-card">
              <div className="login-icon">🔑</div>
              <h2>Prisijungimas</h2>
              <p>Prisijunkite prie savo paskyros.</p>
              <form onSubmit={login}>
                <label htmlFor="email">El. paštas</label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  required
                />
                <label htmlFor="password">Slaptažodis</label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  required
                />
                <button
                  className="primary-button full-button"
                  disabled={loading}
                >
                  {loading ? 'Jungiamasi...' : 'Prisijungti'}
                </button>
              </form>
              <button
                type="button"
                className="link-button"
                onClick={() => { setAuthMode('register'); setMessage('') }}
              >
                Neturite paskyros? Registruokitės
              </button>
              <small>Vartotojas: zaidejas@uzrakinti.lt / demo123<br/>Administratorius: admin@uzrakinti.lt<br/>Vedėjas: gm@uzrakinti.lt<br/>Vadovas: vadovas@uzrakinti.lt</small>
            </div>
          </section>
        )}

        {page === 'rooms' && !selectedRoom && (
          <section>
            <div className="section-intro">
              <div>
                <h2>Pasirinkite savo iššūkį</h2>
                <p>Išsirinkite kambarį ir rezervuokite norimą laiką.</p>
              </div>
              <span className="count-label">{rooms.length} kamb.</span>
            </div>

            <div className="filters">
              <input
                type="text"
                placeholder="Ieškoti kambario pagal pavadinimą..."
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                style={{ flex: 1, minWidth: '180px' }}
              />

              <select
                value={cityFilter}
                onChange={event => setCityFilter(event.target.value)}
              >
                <option value="">Visi miestai / filialai</option>
                {[...new Set(locations.map(l => l.city))].map(city => (
                  <option key={city} value={city}>{city}</option>
                ))}
              </select>

              <select value={theme} onChange={event => setTheme(event.target.value)}>
                <option value="">Visos temos</option>
                {themes.map(item => (
                  <option key={item} value={item}>{translateTheme(item)}</option>
                ))}
              </select>
            </div>

            {rooms.length === 0 ? (
              <p className="empty">Kambarių kol kas nėra arba nepavyko jų įkelti.</p>
            ) : (
              <div className="room-grid">
                {filteredRooms.map(room => (
                  <article className="room-card" key={room.id}>
                    <div className="room-image">
                      <img
                        src={roomImage(room)}
                        alt={`Kambario „${room.name}“ nuotrauka`}
                        onError={event => {
                          event.currentTarget.style.display = 'none'
                        }}
                      />
                      <span className="theme-label">{translateTheme(room.theme)}</span>
                    </div>
                    <div className="room-content">
                      <div className="room-heading">
                        <h3>{room.name}</h3>
                        <span className="difficulty">{room.difficulty}</span>
                      </div>
                      <p className="room-description">{room.description}</p>
                      <div className="room-details">
                        <span>📍 {locations.find(l => l.id === room.locationId)?.name || 'Filialas'}</span>
                        <span>👥 {room.minPlayers}–{room.maxPlayers} žaid.</span>
                        <span>⏱ {room.durationMin} min.</span>
                      </div>
                      <div className="room-footer">
                        <div className="price">
                          {room.pricePerPlayer} € <small>/ žaidėjui</small>
                        </div>
                        <button
                          className="primary-button"
                          onClick={() => openRoom(room)}
                        >
                          Pasirinkti →
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {page === 'rooms' && selectedRoom && (
          <section className="detail-panel">
            <button
              className="back-button"
              onClick={() => {
                setSelectedRoom(null)
                setSelectedSlot(null)
              }}
            >
              ← Grįžti į kambarius
            </button>

            <div className="detail-header">
              <div>
                <p className="eyebrow">{translateTheme(selectedRoom.theme)}</p>
                <h2>{selectedRoom.name}</h2>
                <p>{selectedRoom.description}</p>
              </div>
              <div className="detail-price">
                {selectedRoom.pricePerPlayer} €
                <small> / žaidėjui</small>
              </div>
            </div>

            <div className="detail-facts">
              <span>📍 Filialas: <strong>{getLocationName(selectedRoom.locationId)}</strong></span>
              <span>👥 {selectedRoom.minPlayers}–{selectedRoom.maxPlayers} žaidėjai</span>
              <span>⏱ {selectedRoom.durationMin} min.</span>
              <span>⭐ Sudėtingumas: {selectedRoom.difficulty}</span>
              <span>👤 Amžius: nuo {displayAgeLimit(selectedRoom)} metų</span>
            </div>

            <div className="booking-box">
              <h3>Pasirinkite rezervacijos laiką</h3>
              <p className="booking-description">
                Pasirinkite datą, žaidėjų skaičių ir vieną iš laisvų laikų.
              </p>

              <label htmlFor="booking-date">Data</label>
              <input
                id="booking-date"
                type="date"
                min={new Date().toLocaleDateString('en-CA')}
                value={date}
                onChange={event => changeDate(event.target.value)}
              />

              <label htmlFor="players-count">Žaidėjų skaičius</label>
              <input
                id="players-count"
                type="number"
                min={selectedRoom.minPlayers}
                max={selectedRoom.maxPlayers}
                value={players}
                onChange={event => setPlayers(event.target.value)}
              />

              <h4>Laisvi laikai</h4>
              {availability.length === 0 ? (
                <p className="empty">Šiai dienai laikų nėra arba jie kraunami...</p>
              ) : (
                <div className="slots">
                  {availability.map(slot => (
                    <button
                      key={slot.startAt}
                      disabled={slot.status !== 'free' || loading}
                      className={`slot ${
                        selectedSlot === slot.startAt ? 'selected' : ''
                      } ${slot.status}`}
                      onClick={() => {
                        setSelectedSlot(slot.startAt)
                        setMessage('')
                      }}
                    >
                      {formatTime(slot.startAt)}
                      <small>
                        {selectedSlot === slot.startAt
                          ? 'Pasirinktas'
                          : slot.status === 'free'
                          ? 'Laisvas'
                          : slot.status === 'booked'
                          ? 'Užimtas'
                          : slot.status === 'held'
                          ? 'Užlaikytas'
                          : 'Praėjęs'}
                      </small>
                    </button>
                  ))}
                </div>
              )}

              {selectedSlot && (
                <div className="booking-summary">
                  <h4>Rezervacijos santrauka</h4>
                  <p><strong>Kambarys:</strong> {selectedRoom.name}</p>
                  <p><strong>Filialas:</strong> {getLocationName(selectedRoom.locationId)}</p>
                  <p><strong>Data:</strong> {formatDate(date)}</p>
                  <p><strong>Laikas:</strong> {formatTime(selectedSlot)}</p>
                  <p><strong>Žaidėjai:</strong> {players}</p>
                  {token && (
                    <div className="code-fields">
                      <label htmlFor="promo-code">Nuolaidos kodas</label>
                      <div className="code-row">
                        <input
                          id="promo-code"
                          value={promoCode}
                          placeholder="pvz. RUDUO20"
                          onChange={event => {
                            setPromoCode(event.target.value)
                            setPromoInfo(null)
                          }}
                        />
                        <button type="button" className="secondary-button" onClick={checkPromo}>
                          Taikyti
                        </button>
                      </div>
                      {promoInfo && <p className="code-ok">✓ Nuolaida {promoInfo.discountPct} %</p>}

                      <label htmlFor="voucher-code">Dovanų kuponas</label>
                      <div className="code-row">
                        <input
                          id="voucher-code"
                          value={voucherCode}
                          placeholder="pvz. DOVANA-2026"
                          onChange={event => {
                            setVoucherCode(event.target.value)
                            setVoucherInfo(null)
                          }}
                        />
                        <button type="button" className="secondary-button" onClick={checkVoucher}>
                          Taikyti
                        </button>
                      </div>
                      {voucherInfo && <p className="code-ok">✓ Kupono likutis {Number(voucherInfo.remaining).toFixed(2)} €</p>}
                    </div>
                  )}

                  {(promoInfo || voucherInfo) && (
                    <p className="old-price">
                      Be nuolaidų: {(Number(selectedRoom.pricePerPlayer) * Number(players)).toFixed(2)} €
                    </p>
                  )}
                  <p className="summary-price">
                    Kaina: {estimatePrice().price.toFixed(2)} €
                  </p>
                  {voucherInfo && (
                    <p className="booking-description">
                      Iš kupono: {estimatePrice().byVoucher.toFixed(2)} €, mokėti kortele: {estimatePrice().toPay.toFixed(2)} €
                    </p>
                  )}

                  <button
                    className="primary-button confirm-button"
                    onClick={makeBooking}
                    disabled={
                      loading ||
                      !token ||
                      Number(players) < selectedRoom.minPlayers ||
                      Number(players) > selectedRoom.maxPlayers
                    }
                  >
                    {loading ? 'Vykdoma rezervacija...' : 'Patvirtinti rezervaciją'}
                  </button>

                  {!token && (
                    <p className="login-hint">
                      Norėdami patvirtinti rezervaciją, pirmiausia prisijunkite.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="booking-box reviews-box">
              <h3>
                Atsiliepimai
                {selectedRoom.rating?.count > 0 && (
                  <span className="rating-avg"> ★ {selectedRoom.rating.avg} ({selectedRoom.rating.count})</span>
                )}
              </h3>
              {roomReviews.length === 0 ? (
                <p className="empty">Atsiliepimų dar nėra.</p>
              ) : (
                roomReviews.map(review => (
                  <div key={review.id} className="review-item">
                    <p className="review-head">
                      <span className="stars">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>
                      {' '}{review.author || 'Žaidėjas'} · {new Date(review.createdAt).toLocaleDateString('lt-LT')}
                    </p>
                    {review.text && <p>{review.text}</p>}
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {page === 'profile' && token && (
          <section>
            <div className="section-intro">
              <div>
                <h2>{profile ? `${profile.firstName} ${profile.lastName}` : 'Mano profilis'}</h2>
                <p>{profile?.email}</p>
              </div>
              <button className="primary-button" onClick={downloadMyData}>
                ⬇ Atsisiųsti mano duomenis
              </button>
            </div>

            {profile && (
              <div className="profile-stats">
                <div><strong>{profile.stats.games}</strong><span>sužaista žaidimų</span></div>
                <div><strong>{profile.stats.escapes}</strong><span>sėkmingų pabėgimų</span></div>
                <div><strong>{profile.stats.distinctRooms}</strong><span>skirtingų kambarių</span></div>
              </div>
            )}

            <h3 className="profile-subtitle">Pasiekimai</h3>
            {achievements.length === 0 ? (
              <p className="empty">Pasiekimų dar neturite – jie suteikiami po žaidimų.</p>
            ) : (
              <div className="achievements">
                {achievements.map(a => (
                  <div key={a.code} className="achievement">
                    <span className="achievement-icon">🏆</span>
                    <div>
                      <strong>{a.title}</strong>
                      <small>{new Date(a.earnedAt).toLocaleDateString('lt-LT')}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {page === 'reports' && (userRole === 'manager' || userRole === 'admin') && (
          <section>
            <div className="section-intro">
              <div>
                <h2>Ataskaitos</h2>
                <p>Duomenys iš ClickHouse, rezultatai 10 min. laikomi Redis cache.</p>
              </div>
              {reportMs !== null && <span className="count-label">Atsakymas per {reportMs} ms</span>}
            </div>

            <div className="filters report-filters">
              <select value={reportKey} onChange={event => setReportKey(event.target.value)}>
                {REPORTS.map(r => (
                  <option key={r.key} value={r.key}>{r.label}</option>
                ))}
              </select>
              <input type="date" value={reportFrom} onChange={event => setReportFrom(event.target.value)} />
              <input type="date" value={reportTo} onChange={event => setReportTo(event.target.value)} />
              <button className="primary-button" onClick={loadReport} disabled={loading}>
                Rodyti
              </button>
            </div>

            {reportRows.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {Object.keys(reportRows[0]).filter(c => c !== 'roomId').map(c => (
                        <th key={c}>{REPORT_COLUMNS[c] || c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {reportRows.map((row, i) => (
                      <tr key={i}>
                        {Object.keys(reportRows[0]).filter(c => c !== 'roomId').map(c => (
                          <td key={c}>{formatReportValue(c, row[c])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty">Pasirinkite ataskaitą ir paspauskite „Rodyti“.</p>
            )}
          </section>
        )}

        {page === 'leaderboards' && (
          <section>
            <div className="section-intro">
              <div>
                <h2>Geriausi rezultatai</h2>
                <p>
                  {leaderboardMode === 'nohints'
                    ? 'Komandos, ištrūkusios greičiausiai be nė vienos užuominos (visų laikų rezultatai).'
                    : 'Greičiausiai ištrūkusios komandos (visų laikų rezultatai). Prie laiko pridėtos baudos už užuominas.'}
                </p>
              </div>
            </div>

            <div className="admin-tabs">
              <button
                className={leaderboardMode === 'all' ? 'admin-tab active' : 'admin-tab'}
                onClick={() => setLeaderboardMode('all')}
              >
                🏆 Visi rezultatai
              </button>
              <button
                className={leaderboardMode === 'nohints' ? 'admin-tab active' : 'admin-tab'}
                onClick={() => setLeaderboardMode('nohints')}
              >
                🧠 Be užuominų
              </button>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Vieta</th>
                    <th>Komanda</th>
                    <th>Kambarys</th>
                    <th>Laikas</th>
                    {leaderboardMode === 'all' && <th>Užuominos</th>}
                  </tr>
                </thead>
                <tbody>
                  {leaderboardData.map(row => (
                    <tr key={row.teamId + (row.roomId || '')}>
                      <td style={{ fontWeight: 'bold', color: 'var(--accent-light)' }}>
                        {row.place === 1 ? '🥇 1' : row.place === 2 ? '🥈 2' : row.place === 3 ? '🥉 3' : row.place}
                      </td>
                      <td>{row.team}</td>
                      <td>{row.room}</td>
                      <td>{Math.floor(row.timeSec / 60)} min. {row.timeSec % 60} sek.</td>
                      {leaderboardMode === 'all' && <td>{row.hints === 0 ? '—' : row.hints ?? '?'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {leaderboardData.length === 0 && (
                <p className="empty">Lyderių lentelė kol kas tuščia.</p>
              )}
            </div>
          </section>
        )}

        {page === 'bookings' && (
          <section>
            {!token ? (
              <div className="login-hint" style={{ textAlign: 'center', padding: '40px 0' }}>
                <h2>Norėdami matyti rezervacijas, pirmiausia prisijunkite</h2>
                <button
                  className="primary-button"
                  style={{ marginTop: '15px' }}
                  onClick={() => setPage('login')}
                >
                  Eiti į prisijungimą →
                </button>
              </div>
            ) : (
              <>
                <div className="section-intro">
                  <div>
                    <h2>Mano rezervacijos</h2>
                    <p>Čia matysite savo žaidimų rezervacijas.</p>
                  </div>
                  <button
                    className="secondary-button"
                    onClick={loadBookings}
                    disabled={refreshing}
                  >
                    {refreshing ? 'Atnaujinama...' : '↻ Atnaujinti'}
                  </button>
                </div>

                {reviewBooking && (
                  <form className="booking-box review-form" onSubmit={submitReview}>
                    <h3>Atsiliepimas: {roomName(reviewBooking.roomId)}</h3>
                    <p className="booking-description">
                      Žaidimas {new Date(reviewBooking.startAt).toLocaleString('lt-LT')}. Atsiliepimą galima parašyti tik vieną kartą.
                    </p>
                    <div className="star-picker">
                      {[1, 2, 3, 4, 5].map(n => (
                        <button
                          type="button"
                          key={n}
                          className={n <= reviewRating ? 'star active' : 'star'}
                          onClick={() => setReviewRating(n)}
                          aria-label={`${n} žvaigždutės`}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={reviewText}
                      maxLength={2000}
                      placeholder="Kaip patiko kambarys?"
                      onChange={event => setReviewText(event.target.value)}
                    />
                    <div className="code-row">
                      <button type="submit" className="primary-button">Išsaugoti</button>
                      <button type="button" className="secondary-button" onClick={() => setReviewBooking(null)}>
                        Atšaukti
                      </button>
                    </div>
                  </form>
                )}

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Kambarys</th>
                        <th>Data ir laikas</th>
                        <th>Žaidėjai</th>
                        <th>Kaina</th>
                        <th>Būsena</th>
                        <th>Veiksmas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bookings.map(booking => (
                        <tr key={booking.id}>
                          <td>{roomName(booking.roomId)}</td>
                          <td>{new Date(booking.startAt).toLocaleString('lt-LT')}</td>
                          <td>{booking.playersCount}</td>
                          <td>{booking.totalPrice} €</td>
                          <td>
                            <span className={`booking-status ${booking.status}`}>
                              {booking.status === 'confirmed'
                                ? 'Patvirtinta'
                                : booking.status === 'cancelled'
                                ? 'Atšaukta'
                                : booking.status === 'completed'
                                ? 'Įvykusi'
                                : booking.status}
                            </span>
                          </td>
                          <td>
                            {booking.status === 'confirmed' && (
                              <button
                                className="cancel-button"
                                onClick={() => cancelBooking(booking.id)}
                              >
                                Atšaukti
                              </button>
                            )}
                            {booking.status === 'completed' && !reviewedIds.includes(booking.id) && (
                              <button
                                className="secondary-button small-button"
                                onClick={() => {
                                  setReviewBooking(booking)
                                  setReviewRating(5)
                                  setReviewText('')
                                }}
                              >
                                Įvertinti
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {bookings.length === 0 && (
                    <p className="empty">Rezervacijų dar neturite.</p>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {page === 'gamemaster' && userRole === 'gameMaster' && (
          <section>
            <div className="section-intro">
              <div>
                <h2>Vedėjo panelė</h2>
                <p>Šiandienos žaidimai, laiko stebėjimas ir užuominų siuntimas.</p>
              </div>
              <button className="secondary-button" onClick={loadTodayGames}>
                ↻ Atnaujinti
              </button>
            </div>

            {!activeGame ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Kambarys</th>
                      <th>Laikas</th>
                      <th>Komanda</th>
                      <th>Žaidėjai</th>
                      <th>Būsena</th>
                      <th>Veiksmas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {todayGames.map(game => (
                      <tr key={game.id}>
                        <td>{game.room}</td>
                        <td>{new Date(game.startAt).toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit' })}</td>
                        <td>{game.team || 'Individualūs žaidėjai'}</td>
                        <td>{game.playersCount}</td>
                        <td>
                          <span className={`booking-status ${game.status}`}>
                            {game.status === 'confirmed' ? 'Laukia' : game.status === 'completed' ? 'Baigtas' : game.status}
                          </span>
                        </td>
                        <td>
                          {game.status === 'confirmed' && !game.sessionId && (
                            <button className="primary-button" onClick={() => startGame(game.id)}>
                              Pradėti žaidimą ▶
                            </button>
                          )}
                          {game.sessionId && game.status === 'confirmed' && (
                            <button className="secondary-button" onClick={() => openGameDetails(game.sessionId)}>
                              Valdyti žaidimą ⚙️
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {todayGames.length === 0 && <p className="empty">Šiandien žaidimų nėra.</p>}
              </div>
            ) : (
              <div className="booking-box">
                {gameDetails && (
                  <>
                    <button className="back-button" onClick={() => { setActiveGame(null); setGameDetails(null); }}>
                      ← Grįžti į sąrašą
                    </button>
                    <h3>Kambarys: {gameDetails.room}</h3>
                    <p><strong>Būsena:</strong> {gameDetails.live?.status === 'running' ? 'Vyksta 🟢' : 'Baigtas'}</p>
                    <p><strong>Praėjęs laikas:</strong> {Math.floor((gameDetails.live?.elapsedSec || 0) / 60)} min. {(gameDetails.live?.elapsedSec || 0) % 60} sek.</p>
                    <p><strong>Panaudotos užuominos:</strong> {gameDetails.live?.hintsUsed || 0}</p>

                    <h4>Užuominos</h4>
                    <div style={{ display: 'grid', gap: '10px', marginBottom: '20px' }}>
                      {gameDetails.hints.map(h => (
                        <div key={h.hintId} style={{ display: 'flex', justifyContent: 'space-between', background: '#172033', padding: '10px', borderRadius: '8px', alignItems: 'center' }}>
                          <span>{h.text} {h.sent && '(Išsiųsta ✓)'}</span>
                          <button 
                            className="primary-button" 
                            disabled={h.sent}
                            onClick={() => sendHint(activeGame, h.hintId)}
                          >
                            {h.sent ? 'Išsiųsta' : 'Siųsti užuominą 💡'}
                          </button>
                        </div>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: '15px' }}>
                      <button className="primary-button" style={{ background: '#059669' }} onClick={() => finishGame(activeGame, true)}>
                        🎉 Paskelbti pergalę (Pabėgo)
                      </button>
                      <button className="cancel-button" onClick={() => finishGame(activeGame, false)}>
                        ⏰ Baigti (Laikas baigėsi)
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {page === 'admin' && userRole === 'admin' && (
          <section className="admin-calendar-section">
            <div className="admin-tabs">
              <button
                className={adminTab === 'bookings' ? 'admin-tab active' : 'admin-tab'}
                onClick={() => setAdminTab('bookings')}
              >
                📅 Rezervacijos
              </button>

              <button
                className={adminTab === 'rooms' ? 'admin-tab active' : 'admin-tab'}
                onClick={() => setAdminTab('rooms')}
              >
                🚪 Kambarių valdymas
              </button>

              <button
                className={adminTab === 'locations' ? 'admin-tab active' : 'admin-tab'}
                onClick={() => {
                  setAdminTab('locations')
                  loadLocations()
                }}
              >
                📍 Filialai
              </button>
            </div>

            {adminTab === 'bookings' && (
              <>
                <div className="section-intro">
                  <div>
                    <h2>Rezervacijų kalendorius</h2>
                    <p>Visų vartotojų rezervacijos pagal dienas.</p>
                  </div>
                  <button
                    className="secondary-button"
                    onClick={loadBookings}
                    disabled={refreshing}
                  >
                    {refreshing ? 'Atnaujinama...' : '↻ Atnaujinti'}
                  </button>
                </div>

                <div className="calendar-container">
                  <div className="calendar-header">
                    <button
                      className="calendar-nav"
                      onClick={() => setCalendarMonth(
                        new Date(calendarYear, calendarMonthIndex - 1, 1)
                      )}
                    >
                      ←
                    </button>
                    <h2>{monthName}</h2>
                    <button
                      className="calendar-nav"
                      onClick={() => setCalendarMonth(
                        new Date(calendarYear, calendarMonthIndex + 1, 1)
                      )}
                    >
                      →
                    </button>
                  </div>

                  <div className="calendar-grid">
                    {['Pr', 'An', 'Tr', 'Kt', 'Pn', 'Št', 'Sk'].map(day => (
                      <div className="calendar-weekday" key={day}>{day}</div>
                    ))}

                    {calendarCells.map((calendarDate, index) => {
                      const key = dateKey(calendarDate)
                      const dayBookings = allBookings.filter(
                        booking =>
                          dateKey(booking.startAt) === key &&
                          booking.status === 'confirmed'
                      )

                      return (
                        <button
                          key={index}
                          className={`calendar-day ${
                            calendarDate.getMonth() !== calendarMonthIndex
                              ? 'other-month'
                              : ''
                          } ${key === selectedCalendarDay ? 'selected' : ''}`}
                          onClick={() => setSelectedCalendarDay(key)}
                        >
                          <span className="calendar-day-number">
                            {calendarDate.getDate()}
                          </span>
                          {dayBookings.length > 0 && (
                            <span className="calendar-booking-count">
                              {dayBookings.length} rez.
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="selected-day-bookings">
                  <h2 style={{ color: '#fff' }}>
                    Rezervacijos –{' '}
                    {new Date(selectedCalendarDay + 'T12:00:00').toLocaleDateString('lt-LT')}
                  </h2>

                  {selectedDayBookings.length === 0 ? (
                    <p className="empty">Šią dieną rezervacijų nėra.</p>
                  ) : (
                    <div className="admin-booking-list">
                      {selectedDayBookings.map(booking => (
                        <div className="admin-booking-card" key={booking.id}>
                          <div className="admin-booking-time">
                            {new Date(booking.startAt).toLocaleTimeString('lt-LT', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>

                          <div className="admin-booking-info">
                            <h3>{booking.roomName || roomName(booking.roomId)}</h3>
                            <p>
                              Vartotojas: {booking.userName || booking.email || booking.userId || 'Registruotas vartotojas'}
                            </p>
                            <p>Žaidėjai: {booking.playersCount}</p>
                            <p>Kaina: {booking.totalPrice} €</p>
                          </div>

                          <span className={`booking-status ${booking.status}`}>
                            {booking.status === 'confirmed'
                              ? 'Patvirtinta'
                              : booking.status === 'cancelled'
                              ? 'Atšaukta'
                              : booking.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {adminTab === 'rooms' && (
              <>
                <div className="section-intro">
                  <div>
                    <h2>Kambarių valdymas</h2>
                    <p>Pridėkite naujus kambarius arba redaguokite esamus.</p>
                  </div>

                  <button
                    className="primary-button"
                    onClick={openNewRoomForm}
                  >
                    + Pridėti kambarį
                  </button>
                </div>

                {showRoomForm && (
                  <form className="room-admin-form" onSubmit={saveRoom}>
                    <h2>{editingRoom ? 'Redaguoti kambarį' : 'Naujas kambarys'}</h2>

                    <label>Kambario pavadinimas</label>
                    <input
                      value={roomForm.name}
                      onChange={event =>
                        setRoomForm({ ...roomForm, name: event.target.value })
                      }
                      required
                    />

                    <label>Tema</label>
                    <input
                      value={roomForm.theme}
                      onChange={event =>
                        setRoomForm({ ...roomForm, theme: event.target.value })
                      }
                      placeholder="Pvz., horror, history, adventure"
                      required
                    />

                    <label>Aprašymas</label>
                    <textarea
                      value={roomForm.description}
                      onChange={event =>
                        setRoomForm({ ...roomForm, description: event.target.value })
                      }
                      rows="4"
                      required
                    />

                    <div className="room-form-grid">
                      <div>
                        <label>Sudėtingumas (1–5)</label>
                        <input
                          type="number"
                          min="1"
                          max="5"
                          value={roomForm.difficulty}
                          onChange={event =>
                            setRoomForm({ ...roomForm, difficulty: event.target.value })
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Minimalus žaidėjų skaičius</label>
                        <input
                          type="number"
                          min="1"
                          value={roomForm.minPlayers}
                          onChange={event =>
                            setRoomForm({ ...roomForm, minPlayers: event.target.value })
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Maksimalus žaidėjų skaičius</label>
                        <input
                          type="number"
                          min="1"
                          max="12"
                          value={roomForm.maxPlayers}
                          onChange={event =>
                            setRoomForm({ ...roomForm, maxPlayers: event.target.value })
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Trukmė (min.)</label>
                        <input
                          type="number"
                          min="1"
                          value={roomForm.durationMin}
                          onChange={event =>
                            setRoomForm({ ...roomForm, durationMin: event.target.value })
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Amžiaus riba</label>
                        <input
                          type="number"
                          min="1"
                          value={roomForm.ageLimit}
                          onChange={event =>
                            setRoomForm({ ...roomForm, ageLimit: event.target.value })
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Kaina žaidėjui (€)</label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={roomForm.pricePerPlayer}
                          onChange={event =>
                            setRoomForm({ ...roomForm, pricePerPlayer: event.target.value })
                          }
                          required
                        />
                      </div>
                    </div>

                    <label>Žymos (atskirkite kableliais)</label>
                    <input
                      value={roomForm.tags}
                      onChange={event =>
                        setRoomForm({ ...roomForm, tags: event.target.value })
                      }
                      placeholder="istorija, šnipai, paslaptys"
                    />

                    <label>Žaidimo laikai (atskirkite kableliais)</label>
                    <input
                      value={roomForm.slotTimes}
                      onChange={event =>
                        setRoomForm({ ...roomForm, slotTimes: event.target.value })
                      }
                      placeholder="10:00, 11:30, 13:00"
                      required
                    />

                    <label>Užuominos (eilės tvarka – nuo švelniausios iki beveik atsakymo)</label>
                    {!hintsLoaded ? (
                      <p className="empty">Kraunamos užuominos...</p>
                    ) : (
                      <div className="hint-editor">
                        {roomForm.hints.map((hint, index) => (
                          <div className="hint-row" key={index}>
                            <span className="hint-number">{index + 1}.</span>
                            <input
                              value={hint.text}
                              onChange={event => updateHint(index, 'text', event.target.value)}
                              placeholder="Užuominos tekstas"
                            />
                            <input
                              type="number"
                              min="0"
                              step="30"
                              title="Bauda sekundėmis"
                              className="hint-penalty"
                              value={hint.penaltySec}
                              onChange={event => updateHint(index, 'penaltySec', event.target.value)}
                            />
                            <span className="hint-unit">s</span>
                            <button type="button" className="secondary-button" title="Aukštyn"
                              onClick={() => moveHint(index, -1)} disabled={index === 0}>↑</button>
                            <button type="button" className="secondary-button" title="Žemyn"
                              onClick={() => moveHint(index, 1)} disabled={index === roomForm.hints.length - 1}>↓</button>
                            <button type="button" className="cancel-button" title="Pašalinti"
                              onClick={() => removeHint(index)}>✕</button>
                          </div>
                        ))}
                        <button type="button" className="secondary-button" onClick={addHint}>
                          + Pridėti užuominą
                        </button>
                      </div>
                    )}

                    <div className="room-form-actions">
                      <button type="submit" className="primary-button">
                        {editingRoom ? 'Išsaugoti pakeitimus' : 'Pridėti kambarį'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          setShowRoomForm(false)
                          setEditingRoom(null)
                        }}
                      >
                        Atšaukti
                      </button>
                    </div>
                  </form>
                )}

                <div className="admin-room-list">
                  {adminRooms.length === 0 ? (
                    <p className="empty">Kambarių nerasta.</p>
                  ) : (
                    adminRooms.map(room => (
                      <div className="admin-room-card" key={room.id}>
                        <div>
                          <h3>{room.name}</h3>
                          <p>📍 {locations.find(l => l.id === room.locationId)?.name || 'Filialas'} · {translateTheme(room.theme)}</p>
                          <p>
                            {room.minPlayers}–{room.maxPlayers} žaidėjai · {room.pricePerPlayer} € / žaidėjui
                          </p>
                        </div>

                        <div className="admin-room-actions">
                          <button
                            className="secondary-button"
                            onClick={() => openEditRoomForm(room)}
                          >
                            Redaguoti
                          </button>
                          <button
                            className="cancel-button"
                            onClick={() => deactivateRoom(room)}
                          >
                            Išjungti
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {adminTab === 'locations' && (
              <>
                <div className="section-intro">
                  <div>
                    <h2>Filialų valdymas</h2>
                    <p>Sukurkite naujus filialus arba redaguokite esamus.</p>
                  </div>

                  <button
                    className="primary-button"
                    onClick={openNewLocationForm}
                  >
                    + Pridėti filialą
                  </button>
                </div>

                {showLocationForm && (
                  <form className="room-admin-form" onSubmit={saveLocation}>
                    <h2>{editingLocation ? 'Redaguoti filialą' : 'Naujas filialas'}</h2>

                    <label>Filialo pavadinimas</label>
                    <input
                      value={locationForm.name}
                      onChange={event =>
                        setLocationForm({ ...locationForm, name: event.target.value })
                      }
                      placeholder="Pvz., Vilnius Centras"
                      required
                    />

                    <label>Miestas</label>
                    <input
                      value={locationForm.city}
                      onChange={event =>
                        setLocationForm({ ...locationForm, city: event.target.value })
                      }
                      placeholder="Pvz., Vilnius"
                      required
                    />

                    <label>Adresas</label>
                    <input
                      value={locationForm.address}
                      onChange={event =>
                        setLocationForm({ ...locationForm, address: event.target.value })
                      }
                      placeholder="Pvz., Gedimino pr. 1"
                      required
                    />

                    <div className="room-form-actions">
                      <button type="submit" className="primary-button">
                        {editingLocation ? 'Išsaugoti pakeitimus' : 'Pridėti filialą'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          setShowLocationForm(false)
                          setEditingLocation(null)
                        }}
                      >
                        Atšaukti
                      </button>
                    </div>
                  </form>
                )}

                <div className="admin-room-list">
                  {locations.length === 0 ? (
                    <p className="empty">Filialų nerasta.</p>
                  ) : (
                    locations.map(loc => (
                      <div className="admin-room-card" key={loc.id}>
                        <div>
                          <h3>{loc.name}</h3>
                          <p>📍 {loc.city}, {loc.address}</p>
                        </div>

                        <div className="admin-room-actions">
                          <button
                            className="secondary-button"
                            onClick={() => openEditLocationForm(loc)}
                          >
                            Redaguoti
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </main>

      {successBooking && (
        <div className="success-overlay">
          <div className="success-modal">
            <div className="success-icon">✓</div>
            <p className="eyebrow">UŽRAKINTI</p>
            <h2>Rezervacija patvirtinta!</h2>
            <p className="success-text">
              Puiku! Tavo nuotykis jau suplanuotas. Lauksime tavęs!
            </p>

            <div className="success-details">
              <p><strong>Kambarys:</strong> {successBooking.roomName}</p>
              <p><strong>Data:</strong> {new Date(successBooking.startAt).toLocaleDateString('lt-LT')}</p>
              <p><strong>Laikas:</strong> {formatTime(successBooking.startAt)}</p>
              <p><strong>Žaidėjai:</strong> {successBooking.players}</p>
              {successBooking.basePrice !== successBooking.totalPrice && (
                <p><strong>Be nuolaidos:</strong> {Number(successBooking.basePrice).toFixed(2)} €</p>
              )}
              {successBooking.paidByVoucher > 0 && (
                <p><strong>Apmokėta kuponu:</strong> {Number(successBooking.paidByVoucher).toFixed(2)} €</p>
              )}
              <p className="summary-price">
                Iš viso: {Number(successBooking.totalPrice).toFixed(2)} €
              </p>
            </div>

            <button
              className="primary-button confirm-button"
              onClick={() => {
                setSuccessBooking(null)
                setPage(userRole === 'admin' ? 'admin' : 'bookings')
                setSelectedRoom(null)
              }}
            >
              Grįžti į skydelį
            </button>

            <button
              className="secondary-button success-close"
              onClick={() => setSuccessBooking(null)}
            >
              Uždaryti
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default App