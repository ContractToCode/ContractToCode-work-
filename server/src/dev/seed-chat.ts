/**
 * Sample chat (from screens 6 and 11), for the dev server and the e2e screenshots. Unit tests don't use it.
 */
import type { Types } from 'mongoose';
import { Channel, ChannelRead, Message, User, type MessageDoc } from '../db/models.ts';

const minsAgo = (n: number) => new Date(Date.now() - n * 60_000);

export async function seedChat(): Promise<void> {
  const people = new Map((await User.find({})).map((u) => [u.email.split('@')[0]!, u._id]));
  const id = (who: string) => {
    const v = people.get(who);
    if (!v) throw new Error(`seed-chat: no ${who}`);
    return v;
  };
  const chan = async (key: string): Promise<Types.ObjectId> => (await Channel.findOne({ key }))!._id;
  const dmKey = (a: string, b: string) => `dm:${[String(id(a)), String(id(b))].sort().join(':')}`;
  const dm = async (a: string, b: string) =>
    (
      await Channel.create({ key: dmKey(a, b), kind: 'dm', section: null, memberIds: [id(a), id(b)] })
    )._id;

  const [all, founders, bde, dev] = (await Promise.all(
    ['company', 'section:founders', 'section:bde', 'section:developers'].map(chan),
  )) as [Types.ObjectId, Types.ObjectId, Types.ObjectId, Types.ObjectId];
  const kavitaDm = await dm('aarav', 'kavita');
  const priyaDm = await dm('aarav', 'priya');

  // Oldest first, so ids (which order the history) follow the times.
  const rows: [Types.ObjectId, string, number, string][] = [
    [all, 'aarav', 60 * 26, 'Friday ship is on for 17:00. Please post your updates before then.'],
    [founders, 'kavita', 60 * 5, 'Kaveri want 15% off the retainer. I think we hold at 10%.'],
    [founders, 'aarav', 60 * 4, 'Agreed. Let’s offer 10% for a two-year term.'],
    [bde, 'priya', 95, 'Sent the NammaHealth SOW for the CTO workshop.'],
    [bde, 'sneha', 40, 'Kaveri want an answer by Friday.'],
    [bde, 'vikram', 30, 'Pune Logistics demo is booked for tomorrow 15:00.'],
    [dev, 'ananya', 25, 'Waiting on production Razorpay webhook secret from FinServe client IT team before deploying invoice reconciliation.'],
    [dev, 'rohan', 19, 'RBAC migration is live on staging. Can someone review the tenant isolation queries?'],
    [dev, 'aarav', 6, 'Pinged FinServe CTO on WhatsApp. Should have it in 15 mins.'],
    [priyaDm, 'priya', 50, 'Sent the SOW, thanks!'],
    [kavitaDm, 'kavita', 12, 'Can you check the FinServe invoice?'],
  ];
  const saved: MessageDoc[] = [];
  for (const [channelId, who, ago, text] of rows) {
    saved.push(await Message.create({ channelId, authorId: id(who), text, createdAt: minsAgo(ago), updatedAt: minsAgo(ago) }));
  }
  // Aarav has read #all-hands and his DM with Priya; the rest shows as unread.
  const lastIn = (c: Types.ObjectId) => saved.filter((m) => String(m.channelId) === String(c)).at(-1)!._id;
  await ChannelRead.insertMany([
    { userId: id('aarav'), channelId: all, lastReadId: lastIn(all) },
    { userId: id('aarav'), channelId: priyaDm, lastReadId: lastIn(priyaDm) },
  ]);
}
