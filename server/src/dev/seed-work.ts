/**
 * Sample leads, clients, tasks and calendar events (from the screens), for the dev server and the e2e
 * screenshots. Unit tests don't use it: they start from people and updates only.
 */
import { addDays, istDate } from '@hub/shared/updates.ts';
import { CalendarEventModel, Lead, Task, User } from '../db/models.ts';

const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

export async function seedWork(): Promise<void> {
  const today = istDate();
  const people = new Map((await User.find({})).map((u) => [u.email.split('@')[0]!, u._id]));
  const id = (who: string) => {
    const v = people.get(who);
    if (!v) throw new Error(`seed-work: no ${who}`);
    return v;
  };

  const lead = (o: Record<string, unknown>) => ({ section: 'bde', history: [], ...o });
  const leads = await Lead.insertMany([
    lead({ company: 'Zephyr Foods', contact: 'Anil Kumar', phone: '+91 98450 12873', status: 'talking', ownerId: id('priya'), nextFollowUp: today, openedAt: daysAgo(1), history: [{ at: daysAgo(1), byId: id('priya'), text: 'added the lead' }] }),
    lead({ company: 'Pune Logistics Co.', contact: 'Sameer Patil', phone: '+91 99220 41870', status: 'talking', ownerId: id('vikram'), nextFollowUp: addDays(today, -1), openedAt: daysAgo(5), history: [{ at: daysAgo(5), byId: id('vikram'), text: 'added the lead' }] }),
    lead({ company: 'BlueDart Vendor Portal', contact: 'Ritu Sharma', phone: '+91 98200 33415', status: 'talking', ownerId: id('vikram'), nextFollowUp: addDays(today, 1), openedAt: daysAgo(2), history: [{ at: daysAgo(2), byId: id('vikram'), text: 'added the lead' }] }),
    lead({ company: 'Kaveri Logistics', contact: 'Deepa Rao', phone: '+91 97400 55102', status: 'talking', ownerId: id('sneha'), nextFollowUp: addDays(today, 2), openedAt: daysAgo(9), note: 'Renewal; asked for 15% off the annual retainer.', history: [{ at: daysAgo(9), byId: id('sneha'), text: 'added the lead' }] }),
    lead({ company: 'Saffron Stays', contact: 'Neha Iyer', phone: '+91 90080 77123', status: 'talking', ownerId: id('priya'), nextFollowUp: null, openedAt: daysAgo(0), history: [{ at: daysAgo(0), byId: id('priya'), text: 'added the lead' }] }),
    lead({
      company: 'NammaHealth', contact: 'Dr. Kiran Shetty', phone: '+91 98860 20417', status: 'building', ownerId: id('priya'), openedAt: daysAgo(9), closedAt: daysAgo(7), nextFollowUp: null,
      deal: { amount: 1200000, advancePaid: 400000, deliveryDate: addDays(today, 44), developerId: id('rohan') },
      history: [
        { at: daysAgo(9), byId: id('priya'), text: 'added the lead' },
        { at: daysAgo(7), byId: id('priya'), text: 'closed the deal', amounts: '₹12,00,000, ₹4,00,000 advance' },
        { at: daysAgo(6), byId: id('priya'), text: 'moved it to Building' },
      ],
    }),
    lead({
      company: 'FinServe Billing', contact: 'Arjun Menon', phone: '+91 98455 60321', status: 'review', ownerId: id('vikram'), openedAt: daysAgo(40), closedAt: daysAgo(35), nextFollowUp: null,
      deal: { amount: 1800000, advancePaid: 900000, deliveryDate: addDays(today, 6), developerId: id('ananya') },
      history: [
        { at: daysAgo(40), byId: id('vikram'), text: 'added the lead' },
        { at: daysAgo(35), byId: id('vikram'), text: 'closed the deal', amounts: '₹18,00,000, ₹9,00,000 advance' },
        { at: daysAgo(30), byId: id('aarav'), text: 'moved it to Building' },
        { at: daysAgo(2), byId: id('aarav'), text: 'moved it to Client review' },
      ],
    }),
    lead({ company: 'Gully Games', contact: 'Farhan Ali', phone: '+91 90040 11223', status: 'lost', ownerId: id('sneha'), openedAt: daysAgo(20), nextFollowUp: null, history: [{ at: daysAgo(20), byId: id('sneha'), text: 'added the lead' }, { at: daysAgo(12), byId: id('sneha'), text: 'marked it as lost' }] }),
  ]);
  const client = (name: string) => leads.find((l) => l.company === name)!._id;

  let order = 0;
  const task = (o: Record<string, unknown>) => ({ priority: 'normal', notes: '', blocked: false, order: (order += 1024), createdBy: id('aarav'), ...o });
  await Task.insertMany([
    task({ title: 'Schedule NammaHealth CTO workshop', section: 'bde', assigneeId: id('priya'), status: 'todo', clientId: client('NammaHealth'), dueDate: addDays(today, 2) }),
    task({ title: 'Playwright smoke tests for CSV export', section: 'developers', assigneeId: id('siddharth'), status: 'todo', dueDate: addDays(today, 4) }),
    task({ title: 'Send Pune Logistics the revised proposal', section: 'bde', assigneeId: id('vikram'), status: 'todo', clientId: client('Pune Logistics Co.'), dueDate: addDays(today, -1), priority: 'high' }),
    task({ title: 'FinServe Razorpay webhook secret', section: 'developers', assigneeId: id('ananya'), status: 'doing', clientId: client('FinServe Billing'), blocked: true, priority: 'high', dueDate: today, notes: 'Waiting on FinServe IT for the production webhook secret. Aarav pinged their CTO.' }),
    task({ title: 'Load test tenant isolation queries', section: 'developers', assigneeId: id('rohan'), status: 'doing', clientId: client('NammaHealth'), dueDate: addDays(today, 1) }),
    task({ title: 'Kaveri Logistics 15% retainer discount', section: 'bde', assigneeId: id('sneha'), status: 'review', blocked: true, clientId: client('Kaveri Logistics') }),
    task({ title: 'NammaHealth ₹12L SOW signed', section: 'bde', assigneeId: id('priya'), status: 'done', doneAt: daysAgo(6), clientId: client('NammaHealth') }),
    task({ title: 'Multi-tenant RBAC staging migration', section: 'developers', assigneeId: id('rohan'), status: 'done', doneAt: daysAgo(1), clientId: client('NammaHealth') }),
    task({ title: 'Q1 hiring plan', section: 'founders', assigneeId: id('kavita'), status: 'doing', createdBy: id('kavita'), dueDate: addDays(today, 10) }),
  ]);

  const ev = (o: Record<string, unknown>) => ({ allDay: false, note: '', attendeeIds: [], createdBy: id('aarav'), ...o });
  const wk = (n: number) => addDays(today, n);
  await CalendarEventModel.insertMany([
    ev({ calendar: 'company', title: 'Weekly all-hands', start: at(wk(-1), '10:00'), end: at(wk(-1), '10:45') }),
    ev({ calendar: 'bde', title: 'Kaveri retainer call', start: at(today, '10:00'), end: at(today, '11:00'), attendeeIds: [id('sneha'), id('priya')], createdBy: id('sneha') }),
    ev({ calendar: 'developers', title: 'FinServe PR review', start: at(today, '14:00'), end: at(today, '15:00'), attendeeIds: [id('rohan'), id('ananya')], createdBy: id('rohan') }),
    ev({ calendar: 'developers', title: 'RBAC review', start: at(wk(-2), '11:00'), end: at(wk(-2), '12:30'), createdBy: id('rohan') }),
    ev({ calendar: 'bde', title: 'Pune Logistics demo', start: at(wk(1), '15:00'), end: at(wk(1), '16:00'), createdBy: id('vikram') }),
    ev({ calendar: 'bde', title: 'BlueDart call', start: at(wk(1), '11:00'), end: at(wk(1), '11:30'), createdBy: id('vikram') }),
    ev({ calendar: 'founders', title: 'Pricing review', start: at(wk(2), '16:00'), end: at(wk(2), '17:00'), attendeeIds: [id('aarav'), id('kavita')] }),
    ev({ calendar: 'company', title: 'FinServe production freeze', allDay: true, start: at(today, '00:00'), end: at(wk(1), '00:00') }),
    ev({ calendar: 'developers', title: 'v2.4 release', allDay: true, start: at(wk(1), '00:00'), end: at(wk(2), '00:00'), createdBy: id('rohan') }),
    ev({ calendar: 'holiday', title: 'Republic Day', allDay: true, start: at('2027-01-26', '00:00'), end: at('2027-01-27', '00:00') }),
  ]);
}
