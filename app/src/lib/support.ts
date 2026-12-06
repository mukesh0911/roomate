import {submitSupportTicketV2} from './discoveryGateway';
import {auth} from './firebase';
export const supportTopics = ['account', 'verification', 'safety', 'listing', 'other'] as const;
export async function submitSupportTicket(topic: string, message: string, requestId:string=crypto.randomUUID()): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to send a support request.');
  const text = message.trim();
  if (!supportTopics.includes(topic as typeof supportTopics[number]) || !text || text.length > 4000) {
    throw new Error('Choose a topic and enter a message of up to 4,000 characters.');
  }
  const result = await submitSupportTicketV2({requestId,topic,message:text});
  return result.ticketId;
}
