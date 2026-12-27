import { createContext, useContext, useMemo, useState } from 'react'
import { complaints as seedComplaints, payments as seedPayments, properties as seedProperties, reminders as seedReminders, rooms as seedRooms, tenants as seedTenants } from '../data/seed'
import { TODAY, inr, slugify } from '../lib/format'
import { buildAlerts } from '../lib/insights'

const StoreContext = createContext(null)
const BED_LABELS = ['A', 'B', 'C', 'D']
const BED_COUNT = { Single: 1, Double: 2, Triple: 3, Dorm: 4 }

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function StoreProvider({ children }) {
  const [properties, setProperties] = useState(() => clone(seedProperties))
  const [rooms, setRooms] = useState(() => clone(seedRooms))
  const [tenants, setTenants] = useState(() => clone(seedTenants))
  const [payments, setPayments] = useState(() => clone(seedPayments))
  const [complaints, setComplaints] = useState(() => clone(seedComplaints))
  const [reminders, setReminders] = useState(() => clone(seedReminders))
  const [dismissed, setDismissed] = useState([])
  const [toasts, setToasts] = useState([])

  const notify = (title, detail = '', tone = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setToasts((current) => [...current.slice(-2), { id, title, detail, tone }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 3200)
  }

  const dismissToast = (id) => setToasts((current) => current.filter((toast) => toast.id !== id))

  const nextId = (prefix, list) => {
    const numbers = list.map((item) => Number(String(item.id).replace(prefix, ''))).filter((value) => !Number.isNaN(value))
    return `${prefix}${(numbers.length ? Math.max(...numbers) : 0) + 1}`
  }

  const actions = useMemo(() => {
    const freeTenantBed = (list, tenantId) =>
      list.map((room) => ({
        ...room,
        beds: room.beds.map((bed) =>
          bed.tenantId === tenantId ? { ...bed, tenantId: null, status: 'Vacant' } : bed,
        ),
      }))

    return {
      notify,
      dismissToast,
      addProperty(input) {
        const idBase = slugify(input.name) || `property-${Date.now()}`
        const id = properties.some((property) => property.id === idBase) ? `${idBase}-${properties.length + 1}` : idBase
        const property = {
          id,
          name: input.name.trim(),
          type: input.type,
          city: input.city.trim(),
          area: input.area.trim(),
          address: input.address.trim(),
          manager: input.manager.trim(),
          phone: input.phone.trim(),
          status: input.status,
          floors: Number(input.floors) || 1,
          since: '2026',
          rating: null,
          accent: '#1b6b54',
          amenities: input.amenities,
        }
        setProperties((current) => [property, ...current])
        notify('Property added', `${property.name} is now in the portfolio.`)
        return property
      },
      addRoom(input) {
        const number = input.number.trim()
        const exists = rooms.some(
          (room) => room.propertyId === input.propertyId && room.number.toLowerCase() === number.toLowerCase(),
        )
        if (exists) {
          notify('Room already exists', `Room ${number} is already on this property.`, 'danger')
          return null
        }
        const count = BED_COUNT[input.type] || 1
        const id = `${input.propertyId}-${slugify(number) || Date.now()}`
        const room = {
          id,
          propertyId: input.propertyId,
          number,
          floor: Number(input.floor) || 1,
          type: input.type,
          rent: Number(input.rent) || 0,
          beds: Array.from({ length: count }, (_, index) => ({
            id: `${id}-${BED_LABELS[index]}`,
            label: BED_LABELS[index],
            status: 'Vacant',
            tenantId: null,
          })),
        }
        setRooms((current) => [...current, room])
        notify('Room added', `${number} · ${input.type} is ready to allocate.`)
        return room
      },
      setBedStatus(roomId, bedId, status) {
        setRooms((current) =>
          current.map((room) =>
            room.id !== roomId
              ? room
              : {
                  ...room,
                  beds: room.beds.map((bed) =>
                    bed.id === bedId ? { ...bed, status, tenantId: status === 'Occupied' ? bed.tenantId : null } : bed,
                  ),
                },
          ),
        )
        notify(status === 'Vacant' ? 'Bed back in service' : 'Bed updated')
      },
      addTenant(input) {
        const room = rooms.find((item) => item.id === input.roomId)
        const bed = room?.beds.find((item) => item.id === input.bedId)
        if (!room || !bed || bed.status !== 'Vacant') {
          notify('Choose a vacant bed', 'That bed is no longer available.', 'danger')
          return null
        }
        const id = nextId('t', tenants)
        const tenant = {
          id,
          name: input.name.trim(),
          phone: input.phone.trim(),
          email: input.email.trim(),
          occupation: input.occupation.trim() || 'Resident',
          company: input.company.trim() || '—',
          propertyId: room.propertyId,
          roomId: room.id,
          bedId: bed.id,
          rent: Number(input.rent) || room.rent,
          deposit: Number(input.deposit) || (Number(input.rent) || room.rent) * 2,
          moveIn: input.moveIn || TODAY,
          dueDay: Number(input.dueDay) || 5,
          status: 'Active',
          kyc: input.kyc || 'Pending',
          notes: input.notes?.trim() || '',
          color: '#1b6b54',
        }
        setTenants((current) => [tenant, ...current])
        setRooms((current) =>
          current.map((item) =>
            item.id !== room.id
              ? item
              : {
                  ...item,
                  beds: item.beds.map((itemBed) =>
                    itemBed.id === bed.id ? { ...itemBed, status: 'Occupied', tenantId: id } : itemBed,
                  ),
                },
          ),
        )
        if (tenant.deposit > 0) {
          setPayments((current) => [
            {
              id: nextId('p', current),
              tenantId: id,
              propertyId: tenant.propertyId,
              type: 'Deposit',
              amount: tenant.deposit,
              month: tenant.moveIn.slice(0, 7),
              date: tenant.moveIn,
              method: 'UPI',
              status: 'Paid',
              reference: `UPI${tenant.moveIn.replaceAll('-', '')}${Math.floor(Math.random() * 800 + 100)}`,
            },
            ...current,
          ])
        }
        notify('Resident added', `${tenant.name} is allocated to room ${room.number}${bed.label}.`)
        return tenant
      },
      transferTenant(tenantId, roomId, bedId) {
        const tenant = tenants.find((item) => item.id === tenantId)
        const room = rooms.find((item) => item.id === roomId)
        const bed = room?.beds.find((item) => item.id === bedId)
        if (!tenant || !room || !bed || bed.status !== 'Vacant') {
          notify('Bed unavailable', 'Pick a vacant bed.', 'danger')
          return
        }
        setRooms((current) => {
          const freed = freeTenantBed(current, tenantId)
          return freed.map((item) =>
            item.id !== roomId
              ? item
              : {
                  ...item,
                  beds: item.beds.map((itemBed) =>
                    itemBed.id === bedId ? { ...itemBed, status: 'Occupied', tenantId } : itemBed,
                  ),
                },
          )
        })
        setTenants((current) =>
          current.map((item) =>
            item.id === tenantId
              ? {
                  ...item,
                  propertyId: room.propertyId,
                  roomId: room.id,
                  bedId: bed.id,
                  rent: room.rent,
                  status: item.status === 'Moved out' ? 'Active' : item.status,
                }
              : item,
          ),
        )
        notify('Bed allocated', `${tenant.name} moved to room ${room.number}${bed.label}. Rent is now ${inr(room.rent)}.`)
      },
      moveOut(tenantId) {
        const tenant = tenants.find((item) => item.id === tenantId)
        if (!tenant) return
        setTenants((current) =>
          current.map((item) => (item.id === tenantId ? { ...item, status: 'Moved out' } : item)),
        )
        setRooms((current) => freeTenantBed(current, tenantId))
        notify('Move-out recorded', `${tenant.name}'s bed is vacant again.`)
      },
      recordPayment(input) {
        const amount = Number(input.amount)
        if (!input.tenantId || !amount) {
          notify('Payment needs a resident and amount', '', 'danger')
          return
        }
        const tenant = tenants.find((item) => item.id === input.tenantId)
        setPayments((current) => {
          const existing = current.find(
            (payment) =>
              payment.tenantId === input.tenantId &&
              payment.month === input.month &&
              payment.type === input.type &&
              payment.status !== 'Paid',
          )
          const reference =
            input.reference?.trim() ||
            `${input.method === 'Bank transfer' ? 'NEFT' : input.method === 'Card' ? 'CARD' : input.method === 'Cash' ? 'CASH' : 'UPI'}${String(input.month).replace('-', '')}${Math.floor(Math.random() * 800 + 200)}`
          if (existing) {
            return current.map((payment) =>
              payment.id === existing.id
                ? {
                    ...payment,
                    amount,
                    status: 'Paid',
                    method: input.method,
                    date: input.date || TODAY,
                    reference,
                  }
                : payment,
            )
          }
          return [
            {
              id: nextId('p', current),
              tenantId: input.tenantId,
              propertyId: tenant?.propertyId,
              type: input.type,
              amount,
              month: input.month,
              date: input.date || TODAY,
              method: input.method,
              status: 'Paid',
              reference,
            },
            ...current,
          ]
        })
        notify('Payment recorded', `${tenant?.name || 'Resident'} · ${input.type.toLowerCase()} marked paid.`)
      },
      addComplaint(input) {
        const tenant = tenants.find((item) => item.id === input.tenantId)
        const room = rooms.find((item) => item.id === tenant?.roomId)
        const complaint = {
          id: nextId('c', complaints),
          tenantId: input.tenantId,
          propertyId: tenant?.propertyId,
          roomNumber: room?.number || '',
          title: input.title.trim(),
          category: input.category,
          priority: input.priority,
          status: 'Open',
          created: TODAY,
          resolvedOn: null,
          assignee: input.assignee.trim() || 'Front office',
          description: input.description.trim(),
        }
        setComplaints((current) => [complaint, ...current])
        notify('Complaint logged', complaint.title)
        return complaint
      },
      setComplaintStatus(id, status) {
        setComplaints((current) =>
          current.map((item) =>
            item.id === id
              ? { ...item, status, resolvedOn: status === 'Resolved' ? TODAY : null }
              : item,
          ),
        )
        notify(status === 'Resolved' ? 'Complaint resolved' : 'Complaint updated')
      },
      addReminder(input) {
        const reminder = {
          id: `r${Date.now()}`,
          title: input.title.trim(),
          detail: input.detail.trim(),
          due: input.due,
          severity: input.severity,
          done: false,
        }
        setReminders((current) => [reminder, ...current])
        notify('Reminder added', reminder.title)
      },
      toggleReminder(id) {
        setReminders((current) =>
          current.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
        )
      },
      dismissAlert(id) {
        setDismissed((current) => (current.includes(id) ? current : [...current, id]))
      },
    }
    // Actions close over the latest snapshot. Recreating them each render keeps handlers correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complaints, payments, properties, reminders, rooms, tenants])

  const alerts = useMemo(
    () => buildAlerts({ payments, complaints, tenants, rooms, properties }).filter((alert) => !dismissed.includes(alert.id)),
    [complaints, dismissed, payments, properties, rooms, tenants],
  )

  const value = {
    properties,
    rooms,
    tenants,
    payments,
    complaints,
    reminders,
    alerts,
    toasts,
    ...actions,
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const context = useContext(StoreContext)
  if (!context) throw new Error('useStore must be used within StoreProvider')
  return context
}
