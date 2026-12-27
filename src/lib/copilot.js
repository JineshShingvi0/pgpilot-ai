import { CURRENT_MONTH, formatDate, formatMonth, inr, pct } from './format'
import { bedStats, monthTotals, sum } from './insights'

function propertyMatch(properties, query) {
  return properties.find((property) => {
    const name = property.name.toLowerCase()
    const area = property.area.toLowerCase()
    return query.includes(name) || query.includes(area)
  })
}

function cityMatch(properties, query) {
  return [...new Set(properties.map((property) => property.city))].find((city) =>
    query.includes(city.toLowerCase()),
  )
}

function tenantMatch(tenants, query) {
  return tenants.find((tenant) => query.includes(tenant.name.toLowerCase()))
}

function listLines(items) {
  if (!items.length) return 'None right now.'
  return items.map((item) => `• ${item}`).join('\n')
}

export function answerQuestion(query, state) {
  const q = query.trim().toLowerCase()
  const { properties, rooms, tenants, payments, complaints } = state
  const property = propertyMatch(properties, q)
  const city = cityMatch(properties, q)
  const tenant = tenantMatch(tenants, q)

  const follow = [
    'Who has overdue rent?',
    'Which beds are vacant?',
    'Summarise open complaints',
    'How much did we collect in December?',
  ]

  if (!q) {
    return {
      text: 'Ask about occupancy, rent, vacancies, complaints, or a resident by name.',
      prompts: follow,
    }
  }

  if (tenant && (q.includes('who') || q.includes('tenant') || q.includes('resident') || q.includes(tenant.name.toLowerCase()))) {
    const room = rooms.find((item) => item.id === tenant.roomId)
    const home = properties.find((item) => item.id === tenant.propertyId)
    const due = payments.filter(
      (payment) => payment.tenantId === tenant.id && payment.month === CURRENT_MONTH && payment.type === 'Rent',
    )
    const open = complaints.filter((item) => item.tenantId === tenant.id && item.status !== 'Resolved')
    return {
      text: [
        `${tenant.name} is ${tenant.status.toLowerCase()} at ${home?.name || 'a property'}${room ? `, room ${room.number} bed ${room.beds.find((bed) => bed.id === tenant.bedId)?.label || ''}` : ''}.`,
        `${tenant.occupation} · ${tenant.company}. Rent ${inr(tenant.rent)} · deposit ${inr(tenant.deposit)}. KYC ${tenant.kyc.toLowerCase()}. Moved in ${formatDate(tenant.moveIn)}.`,
        due[0] ? `December rent is ${due[0].status.toLowerCase()} (${inr(due[0].amount)}).` : 'No December rent invoice on file.',
        open.length
          ? `Open complaints:\n${listLines(open.map((item) => `${item.title} (${item.priority}, ${item.status})`))}`
          : 'No open complaints.',
      ].join('\n\n'),
      prompts: [`Any vacant beds in ${home?.name || 'the portfolio'}?`, 'Who else is on notice?'],
    }
  }

  if (q.includes('notice')) {
    const people = tenants.filter((item) => item.status === 'Notice')
    return {
      text: people.length
        ? `Residents serving notice:\n${listLines(
            people.map((item) => {
              const home = properties.find((property) => property.id === item.propertyId)
              return `${item.name} · ${home?.name || 'Property'} · rent ${inr(item.rent)}`
            }),
          )}`
        : 'Nobody is currently serving notice.',
      prompts: follow,
    }
  }

  if (q.includes('complaint') || q.includes('ticket') || q.includes('issue')) {
    const scoped = complaints.filter((item) => {
      if (property) return item.propertyId === property.id
      if (city) return properties.find((home) => home.id === item.propertyId)?.city === city
      return true
    })
    const open = scoped.filter((item) => item.status !== 'Resolved')
    const high = open.filter((item) => item.priority === 'High')
    const where = property?.name || city || 'the portfolio'
    return {
      text: [
        `${open.length} open complaint${open.length === 1 ? '' : 's'} across ${where}. ${high.length} marked high priority.`,
        listLines(
          open.slice(0, 6).map((item) => {
            const person = tenants.find((resident) => resident.id === item.tenantId)
            return `${item.title} — ${item.status}, ${item.priority}${person ? ` · ${person.name}` : ''}`
          }),
        ),
      ].join('\n\n'),
      prompts: ['Which complaints are high priority?', 'How is occupancy this month?'],
    }
  }

  if (q.includes('vacant') || q.includes('available') || q.includes('empty bed')) {
    const scopedRooms = property
      ? rooms.filter((room) => room.propertyId === property.id)
      : city
        ? rooms.filter((room) => properties.find((home) => home.id === room.propertyId)?.city === city)
        : rooms
    const beds = scopedRooms.flatMap((room) =>
      room.beds
        .filter((bed) => bed.status === 'Vacant')
        .map((bed) => {
          const home = properties.find((item) => item.id === room.propertyId)
          return `${home?.name || 'Property'} · room ${room.number}${bed.label} · ${room.type} · ${inr(room.rent)}`
        }),
    )
    const where = property?.name || city || 'the portfolio'
    return {
      text: beds.length
        ? `${beds.length} vacant bed${beds.length === 1 ? '' : 's'} in ${where}:\n\n${listLines(beds.slice(0, 10))}${beds.length > 10 ? `\n• ${beds.length - 10} more in Rooms & Beds` : ''}`
        : `No vacant beds in ${where}.`,
      prompts: ['What is the occupancy rate?', 'Who has overdue rent?'],
    }
  }

  if (q.includes('deposit')) {
    const held = payments.filter((payment) => payment.type === 'Deposit' && payment.status === 'Paid')
    const scoped = property ? held.filter((payment) => payment.propertyId === property.id) : held
    return {
      text: `${inr(sum(scoped))} in deposits ${property ? `at ${property.name}` : 'held across the portfolio'} from ${scoped.length} receipts.`,
      prompts: follow,
    }
  }

  if (q.includes('overdue') || q.includes('pending') || q.includes('due') || q.includes('outstanding')) {
    const rows = payments.filter(
      (payment) => payment.type === 'Rent' && payment.month === CURRENT_MONTH && payment.status !== 'Paid',
    )
    const scoped = rows.filter((payment) => {
      if (property) return payment.propertyId === property.id
      if (city) return properties.find((home) => home.id === payment.propertyId)?.city === city
      return true
    })
    const overdue = scoped.filter((payment) => payment.status === 'Overdue')
    const pending = scoped.filter((payment) => payment.status === 'Pending')
    const describe = (payment) => {
      const person = tenants.find((item) => item.id === payment.tenantId)
      return `${person?.name || 'Tenant'} · ${inr(payment.amount)} · ${payment.status.toLowerCase()} · due ${formatDate(payment.date)}`
    }
    return {
      text: [
        `${inr(sum(overdue))} overdue and ${inr(sum(pending))} still upcoming for ${formatMonth(CURRENT_MONTH)}.`,
        listLines([...overdue, ...pending].slice(0, 8).map(describe)),
      ].join('\n\n'),
      prompts: ['How much has been collected?', 'Summarise open complaints'],
    }
  }

  if (q.includes('occupan') || q.includes('filled') || q.includes('how full')) {
    const stats = bedStats(rooms, property?.id)
    const cityRooms = city
      ? rooms.filter((room) => properties.find((home) => home.id === room.propertyId)?.city === city)
      : null
    const statsCity = cityRooms ? bedStats(cityRooms) : null
    const focus = property ? stats : statsCity || stats
    const where = property?.name || city || 'the portfolio'
    const lines = property
      ? []
      : properties.map((home) => {
          const local = bedStats(rooms, home.id)
          return `${home.name} · ${local.occupied}/${local.total} beds · ${pct(local.rate)}`
        })
    return {
      text: [
        `${where} is ${pct(focus.rate)} occupied — ${focus.occupied} filled, ${focus.vacant} vacant, ${focus.maintenance} in maintenance.`,
        lines.length ? listLines(lines) : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      prompts: ['Which beds are vacant?', 'What rent is still pending?'],
    }
  }

  if (
    q.includes('revenue') ||
    q.includes('collect') ||
    q.includes('rent roll') ||
    q.includes('billed') ||
    q.includes('money')
  ) {
    const month = q.includes('nov') ? '2026-11' : CURRENT_MONTH
    const rows = payments.filter((payment) => {
      if (payment.type !== 'Rent' || payment.month !== month) return false
      if (property) return payment.propertyId === property.id
      if (city) return properties.find((home) => home.id === payment.propertyId)?.city === city
      return true
    })
    const totals = {
      billed: sum(rows),
      collected: sum(rows.filter((row) => row.status === 'Paid')),
      outstanding: sum(rows.filter((row) => row.status !== 'Paid')),
    }
    const where = property?.name || city || 'the portfolio'
    const current = monthTotals(payments, CURRENT_MONTH)
    return {
      text: [
        `${formatMonth(month)} rent for ${where}: ${inr(totals.collected)} collected of ${inr(totals.billed)} billed (${pct(totals.billed ? totals.collected / totals.billed : 0)}).`,
        `Outstanding in this view: ${inr(totals.outstanding)}.`,
        !property && !city ? `Portfolio collection for December is ${pct(current.rate)}.` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      prompts: ['Who has overdue rent?', 'Break occupancy down by property'],
    }
  }

  if (q.includes('tenant') || q.includes('resident') || q.includes('how many')) {
    const people = tenants.filter((item) => item.status !== 'Moved out')
    const scoped = property
      ? people.filter((item) => item.propertyId === property.id)
      : city
        ? people.filter((item) => properties.find((home) => home.id === item.propertyId)?.city === city)
        : people
    return {
      text: `${scoped.length} active residents ${property ? `at ${property.name}` : city ? `in ${city}` : 'in the portfolio'}. ${scoped.filter((item) => item.status === 'Notice').length} are serving notice and ${scoped.filter((item) => item.kyc === 'Pending').length} still need KYC.`,
      prompts: follow,
    }
  }

  if (q.includes('help') || q.includes('what can')) {
    return {
      text: 'I read the sample portfolio in this browser. Ask about occupancy, December collections, overdue rent, vacant beds, complaints, deposits, notice periods, or a resident by name.',
      prompts: follow,
    }
  }

  const stats = bedStats(rooms)
  const totals = monthTotals(payments, CURRENT_MONTH)
  return {
    text: `I could not match that exactly. Right now the portfolio is ${pct(stats.rate)} occupied and December collection is ${inr(totals.collected)} of ${inr(totals.billed)}.\n\nTry a resident name, a property such as Maple House, or one of the suggestions.`,
    prompts: follow,
  }
}
