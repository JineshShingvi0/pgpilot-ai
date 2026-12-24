import { MONTHS, addDays } from '../lib/format'

const FIRST = [
  'Aisha', 'Rohan', 'Meera', 'Kabir', 'Ananya', 'Vikram', 'Sana', 'Arjun', 'Diya',
  'Harsh', 'Neha', 'Aditya', 'Priya', 'Imran', 'Lavanya', 'Nikhil', 'Fatima', 'Dev',
]
const LAST = [
  'Khan', 'Desai', 'Iyer', 'Shah', 'Reddy', 'Nair', 'Qureshi', 'Patel', 'Menon',
  'Gupta', 'Kulkarni', 'Rao', 'Nambiar', 'Sheikh', 'Joshi', 'Banerjee', 'Pillai', 'Verma',
]
const JOBS = [
  ['Software engineer', 'Razorpay'],
  ['Product designer', 'Swiggy'],
  ['CA article', 'Deloitte'],
  ['MBA student', 'ISB Hyderabad'],
  ['Data analyst', 'PhonePe'],
  ['Nurse', 'Apollo Hospitals'],
  ['Architect', 'Studio Lotus'],
  ['PhD scholar', 'IISc Bengaluru'],
  ['Marketing associate', 'CRED'],
  ['Civil engineer', 'L&T'],
  ['Pharmacist', 'Apollo Pharmacy'],
  ['UX researcher', 'Freshworks'],
  ['Consultant', 'Zerodha'],
  ['Junior lawyer', 'Trilegal'],
  ['Graphic designer', 'Meesho'],
  ['Analyst', 'Flipkart'],
]
const COLORS = ['#1b6b54', '#2a6d86', '#8d6a2f', '#c0562a', '#3d5a4c', '#6b4c7a', '#8a4d3a']
const NOTES = {
  2: 'Works night shifts. Please keep the corridor quiet after 10 pm.',
  7: 'Asked for a top bunk when a dorm bed frees up.',
  15: 'Vegetarian meals only.',
  21: 'Travels to Mumbai on the first weekend of every month.',
  28: 'KYC document is a passport, not an Aadhaar card.',
}

export const properties = [
  {
    id: 'maple',
    name: 'Maple House',
    type: 'PG',
    city: 'Bengaluru',
    area: 'Koramangala',
    address: '42, 4th Block, 80 Feet Road',
    manager: 'Anita Rao',
    phone: '+91 98450 22110',
    status: 'Active',
    floors: 4,
    since: '2021',
    rating: 4.7,
    accent: '#1b6b54',
    amenities: ['Wi-Fi', 'Meals', 'Laundry', 'Power backup', 'Housekeeping'],
  },
  {
    id: 'cedar',
    name: 'Cedar Court',
    type: 'Co-living',
    city: 'Bengaluru',
    area: 'HSR Layout',
    address: '18, 27th Main, Sector 1',
    manager: 'Kiran Das',
    phone: '+91 98860 11420',
    status: 'Active',
    floors: 5,
    since: '2023',
    rating: 4.5,
    accent: '#2a6d86',
    amenities: ['Wi-Fi', 'Gym corner', 'Meals', 'Housekeeping', 'Parking'],
  },
  {
    id: 'lotus',
    name: 'Lotus Stay',
    type: 'PG',
    city: 'Pune',
    area: 'Kothrud',
    address: '7, Paud Road, near MIT College',
    manager: 'Sneha Patil',
    phone: '+91 98220 44198',
    status: 'Active',
    floors: 3,
    since: '2019',
    rating: 4.6,
    accent: '#8d6a2f',
    amenities: ['Wi-Fi', 'Meals', 'Laundry', 'Study room'],
  },
  {
    id: 'north',
    name: 'Northline Hostel',
    type: 'Hostel',
    city: 'Pune',
    area: 'Viman Nagar',
    address: '91, Sakore Nagar, Phoenix side',
    manager: 'Rohit Kale',
    phone: '+91 97654 33012',
    status: 'Active',
    floors: 3,
    since: '2020',
    rating: 4.2,
    accent: '#3d5a4c',
    amenities: ['Wi-Fi', 'Meals', 'Laundry', 'Common lounge'],
  },
  {
    id: 'saffron',
    name: 'Saffron Nest',
    type: 'PG',
    city: 'Hyderabad',
    area: 'Gachibowli',
    address: '23, Telecom Nagar, near ORR',
    manager: 'Farhan Ali',
    phone: '+91 90000 81244',
    status: 'Active',
    floors: 4,
    since: '2022',
    rating: 4.4,
    accent: '#c0562a',
    amenities: ['Wi-Fi', 'Meals', 'Power backup', 'Housekeeping'],
  },
  {
    id: 'harbour',
    name: 'Harbour Rooms',
    type: 'Co-living',
    city: 'Hyderabad',
    area: 'Madhapur',
    address: '5, Ayyappa Society, Image Gardens',
    manager: 'Meera Joseph',
    phone: '+91 98490 22018',
    status: 'Onboarding',
    floors: 3,
    since: '2026',
    rating: null,
    accent: '#6b4c7a',
    amenities: ['Wi-Fi', 'Meals', 'Parking', 'Housekeeping'],
  },
]

const layouts = {
  maple: [
    ['101', 1, 'Double', 14500, 'OO'],
    ['102', 1, 'Single', 19200, 'O'],
    ['201', 2, 'Triple', 11200, 'OOV'],
    ['202', 2, 'Double', 14800, 'OM'],
    ['301', 3, 'Single', 20500, 'O'],
    ['302', 3, 'Double', 15000, 'OV'],
  ],
  cedar: [
    ['A1', 1, 'Single', 22000, 'O'],
    ['A2', 1, 'Double', 16500, 'OO'],
    ['B1', 2, 'Double', 16800, 'OV'],
    ['B2', 2, 'Single', 23000, 'O'],
    ['C1', 3, 'Triple', 13000, 'OOM'],
  ],
  lotus: [
    ['11', 1, 'Double', 12500, 'OO'],
    ['12', 1, 'Double', 12500, 'OV'],
    ['21', 2, 'Triple', 9800, 'OOO'],
    ['22', 2, 'Single', 16000, 'O'],
    ['31', 3, 'Double', 13000, 'OM'],
  ],
  north: [
    ['D1', 1, 'Dorm', 7500, 'OOOV'],
    ['D2', 1, 'Dorm', 7500, 'OOOO'],
    ['S1', 2, 'Single', 14000, 'O'],
    ['S2', 2, 'Double', 9800, 'OV'],
    ['S3', 2, 'Double', 9800, 'OO'],
  ],
  saffron: [
    ['101', 1, 'Double', 13500, 'OO'],
    ['102', 1, 'Single', 17500, 'V'],
    ['201', 2, 'Triple', 10500, 'OOV'],
    ['202', 2, 'Double', 13800, 'OO'],
    ['301', 3, 'Single', 18000, 'O'],
  ],
  harbour: [
    ['G1', 1, 'Double', 15500, 'OV'],
    ['G2', 1, 'Single', 21000, 'V'],
    ['G3', 2, 'Double', 16000, 'VV'],
    ['G4', 2, 'Triple', 12000, 'VVM'],
  ],
}

const BED_LABELS = ['A', 'B', 'C', 'D']

function phoneFor(index) {
  const digits = String(41000000 + index * 173).padStart(8, '0').slice(0, 8)
  return `+91 98${digits.slice(0, 3)} ${digits.slice(3)}`
}

function makeTenant(index, property, room, bed) {
  const name = `${FIRST[index % FIRST.length]} ${LAST[Math.floor(index / FIRST.length) % LAST.length]}`
  const [occupation, company] = JOBS[index % JOBS.length]
  const moveIn = addDays('2025-04-02', index * 13)
  return {
    id: `t${index + 1}`,
    name,
    phone: phoneFor(index),
    email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@email.com`,
    occupation,
    company,
    propertyId: property.id,
    roomId: room.id,
    bedId: bed.id,
    rent: room.rent,
    deposit: room.rent * 2,
    moveIn,
    dueDay: [3, 5, 7, 10, 28][index % 5],
    status: index !== 0 && index % 14 === 0 ? 'Notice' : 'Active',
    kyc: index % 10 === 3 ? 'Pending' : 'Verified',
    notes: NOTES[index] || '',
    color: COLORS[index % COLORS.length],
  }
}

export const rooms = []
export const tenants = []

properties.forEach((property) => {
  layouts[property.id].forEach(([number, floor, type, rent, pattern]) => {
    const room = {
      id: `${property.id}-${number}`,
      propertyId: property.id,
      number: String(number),
      floor,
      type,
      rent,
      beds: [],
    }
    pattern.split('').forEach((code, bedIndex) => {
      const bed = {
        id: `${room.id}-${BED_LABELS[bedIndex]}`,
        label: BED_LABELS[bedIndex],
        status: code === 'O' ? 'Occupied' : code === 'M' ? 'Maintenance' : 'Vacant',
        tenantId: null,
      }
      if (code === 'O') {
        const tenant = makeTenant(tenants.length, property, room, bed)
        bed.tenantId = tenant.id
        tenants.push(tenant)
      }
      room.beds.push(bed)
    })
    rooms.push(room)
  })
})

const METHODS = ['UPI', 'Bank transfer', 'UPI', 'Card', 'Cash']
let refSeq = 4800

function reference(method, month) {
  refSeq += 1
  const code = { UPI: 'UPI', 'Bank transfer': 'NEFT', Card: 'CARD', Cash: 'CASH' }[method]
  return `${code}${month.replace('-', '')}${refSeq}`
}

export const payments = []
let paymentSerial = 1

tenants.forEach((tenant, index) => {
  const depositMonth = tenant.moveIn.slice(0, 7)
  const depositMethod = METHODS[index % METHODS.length]
  payments.push({
    id: `p${paymentSerial++}`,
    tenantId: tenant.id,
    propertyId: tenant.propertyId,
    type: 'Deposit',
    amount: tenant.deposit,
    month: depositMonth,
    date: tenant.moveIn,
    method: depositMethod,
    status: 'Paid',
    reference: reference(depositMethod, depositMonth),
  })

  MONTHS.forEach((month) => {
    if (month.key < depositMonth) return
    const method = METHODS[(index + month.key.length) % METHODS.length]
    let status = 'Paid'
    if (month.key === '2026-12') {
      const roll = index % 7
      if (roll >= 4) status = tenant.dueDay < 24 ? 'Overdue' : 'Pending'
    }
    const date =
      status === 'Paid' && month.key === '2026-12' && tenant.dueDay > 24
        ? '2026-12-20'
        : `${month.key}-${String(tenant.dueDay).padStart(2, '0')}`
    payments.push({
      id: `p${paymentSerial++}`,
      tenantId: tenant.id,
      propertyId: tenant.propertyId,
      type: 'Rent',
      amount: tenant.rent,
      month: month.key,
      date,
      method: status === 'Paid' ? method : '',
      status,
      reference: status === 'Paid' ? reference(method, month.key) : '',
    })
  })

  if (index % 17 === 0) {
    payments.push({
      id: `p${paymentSerial++}`,
      tenantId: tenant.id,
      propertyId: tenant.propertyId,
      type: 'Fine',
      amount: 500,
      month: '2026-11',
      date: '2026-11-12',
      method: 'UPI',
      status: 'Paid',
      reference: reference('UPI', '2026-11'),
    })
  }
})

const stories = [
  {
    propertyId: 'maple',
    slot: 0,
    title: 'AC blows warm air after 8 pm',
    category: 'Maintenance',
    priority: 'High',
    status: 'Open',
    created: '2026-12-18',
    assignee: 'Facility team',
    description:
      'The split AC cools for a few minutes and then blows warm air. It has been unreliable since Monday, and the room stays above 28°C at night.',
  },
  {
    propertyId: 'maple',
    slot: 2,
    title: 'Wi-Fi drops between 11 pm and 1 am',
    category: 'Wi-Fi',
    priority: 'High',
    status: 'In progress',
    created: '2026-12-15',
    assignee: 'Network vendor',
    description:
      'Upper-floor connections disconnect late at night. Two residents missed work calls. The vendor replaced the access point and is watching it through the week.',
  },
  {
    propertyId: 'cedar',
    slot: 1,
    title: 'Washing machine on floor 1 is stuck',
    category: 'Maintenance',
    priority: 'Medium',
    status: 'Open',
    created: '2026-12-20',
    assignee: 'Facility team',
    description:
      'The machine stops mid-cycle and shows an unbalanced-load error even when the drum is even. Residents are using the floor 2 machine.',
  },
  {
    propertyId: 'lotus',
    slot: 0,
    title: 'Monday dinner was undercooked',
    category: 'Food',
    priority: 'Medium',
    status: 'In progress',
    created: '2026-12-08',
    assignee: 'Kitchen',
    description:
      'The dal and rice arrived undercooked. Kitchen has been asked to hold the evening service until the cook signs off on temperature.',
  },
  {
    propertyId: 'lotus',
    slot: 3,
    title: 'Geyser takes twenty minutes to heat',
    category: 'Maintenance',
    priority: 'Medium',
    status: 'Open',
    created: '2026-11-28',
    assignee: 'Facility team',
    description:
      'The bathroom geyser in room 21 heats very slowly. Residents are late for morning classes. This has been open since late November.',
  },
  {
    propertyId: 'north',
    slot: 4,
    title: 'Corridor light on the second floor flickers',
    category: 'Maintenance',
    priority: 'Low',
    status: 'In progress',
    created: '2026-12-11',
    assignee: 'Facility team',
    description: 'The tube light outside S1 and S2 flickers after sunset. A replacement fitting is already on site.',
  },
  {
    propertyId: 'north',
    slot: 1,
    title: 'Room was not cleaned this week',
    category: 'Housekeeping',
    priority: 'Medium',
    status: 'Resolved',
    created: '2026-12-05',
    resolvedOn: '2026-12-06',
    assignee: 'Housekeeping',
    description: 'Dorm D1 missed the Wednesday clean. Housekeeping completed it the next morning and reset the roster.',
  },
  {
    propertyId: 'saffron',
    slot: 0,
    title: 'Access card does not open the gate',
    category: 'Security',
    priority: 'High',
    status: 'Open',
    created: '2026-12-21',
    assignee: 'Front office',
    description:
      'The resident card is declined at the main gate after 9 pm. They have been using the intercom. Front office is reissuing the card today.',
  },
  {
    propertyId: 'saffron',
    slot: 2,
    title: 'Electricity line duplicated on the invoice',
    category: 'Billing',
    priority: 'Medium',
    status: 'In progress',
    created: '2026-12-09',
    assignee: 'Accounts',
    description:
      'November electricity appears twice on the December statement. Accounts is checking the meter export before the next receipt goes out.',
  },
  {
    propertyId: 'cedar',
    slot: 3,
    title: 'Window latch in B2 does not close',
    category: 'Maintenance',
    priority: 'Low',
    status: 'Resolved',
    created: '2026-12-02',
    resolvedOn: '2026-12-04',
    assignee: 'Facility team',
    description: 'The street-facing latch was loose and rattled at night. A new latch was fitted on 4 December.',
  },
  {
    propertyId: 'harbour',
    slot: 0,
    title: 'No deposit receipt shared yet',
    category: 'Billing',
    priority: 'High',
    status: 'Open',
    created: '2026-12-16',
    assignee: 'Accounts',
    description:
      'The first resident at Harbour Rooms paid the deposit by UPI but has not received a PDF receipt. Accounts needs to send it before onboarding continues.',
  },
  {
    propertyId: 'maple',
    slot: 5,
    title: 'Washbasin leak in room 302',
    category: 'Maintenance',
    priority: 'Medium',
    status: 'Resolved',
    created: '2026-12-01',
    resolvedOn: '2026-12-03',
    assignee: 'Facility team',
    description: 'Water pooled under the washbasin each morning. The trap was reseated and the cabinet dried out.',
  },
]

export const complaints = []
let complaintSerial = 1

const routine = [
  ['Housekeeping', 'Common washroom needed a deep clean', 'Low'],
  ['Maintenance', 'Tube light replaced in the corridor', 'Low'],
  ['Wi-Fi', 'Router needed a restart', 'Medium'],
  ['Food', 'Breakfast timing was later than posted', 'Low'],
  ['Billing', 'Rent receipt copy requested', 'Medium'],
]

MONTHS.forEach((month, monthIndex) => {
  if (month.key === '2026-12') return
  for (let copy = 0; copy < 2; copy += 1) {
    const created = `${month.key}-${String(4 + copy * 9).padStart(2, '0')}`
    const eligible = tenants.filter((tenant) => tenant.moveIn <= created)
    if (!eligible.length) return
    const tenant = eligible[(monthIndex + copy * 3) % eligible.length]
    const room = rooms.find((item) => item.id === tenant.roomId)
    const [category, title, priority] = routine[(monthIndex + copy) % routine.length]
    complaints.push({
      id: `c${complaintSerial++}`,
      tenantId: tenant.id,
      propertyId: tenant.propertyId,
      roomNumber: room?.number || '',
      title,
      category,
      priority,
      status: 'Resolved',
      created,
      resolvedOn: addDays(created, 2 + copy),
      assignee: category === 'Food' ? 'Kitchen' : category === 'Billing' ? 'Accounts' : 'Housekeeping',
      description: `${title}. Closed during the regular weekly round at ${properties.find((item) => item.id === tenant.propertyId)?.name}.`,
    })
  }
})

stories.forEach((story) => {
  const pool = tenants.filter((tenant) => tenant.propertyId === story.propertyId)
  const tenant = pool[story.slot]
  if (!tenant) return
  const room = rooms.find((item) => item.id === tenant.roomId)
  complaints.push({
    id: `c${complaintSerial++}`,
    tenantId: tenant.id,
    propertyId: story.propertyId,
    roomNumber: room?.number || '',
    title: story.title,
    category: story.category,
    priority: story.priority,
    status: story.status,
    created: story.created,
    resolvedOn: story.resolvedOn || null,
    assignee: story.assignee,
    description: story.description,
  })
})

export const reminders = [
  {
    id: 'r1',
    title: 'Send Harbour Rooms onboarding pack',
    detail: 'House rules, meal timings, and the deposit receipt for the first resident.',
    due: '2026-12-26',
    severity: 'high',
    done: false,
  },
  {
    id: 'r2',
    title: 'Confirm January menu with the kitchen',
    detail: 'Lotus Stay and Northline share the Pune vendor. Lock the menu before the 28th.',
    due: '2026-12-28',
    severity: 'medium',
    done: false,
  },
]
