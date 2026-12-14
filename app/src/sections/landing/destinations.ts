export const destinations = [
  'Bengaluru',
  'Mumbai',
  'Delhi NCR',
  'Pune',
  'Hyderabad',
  'Chennai',
  'Gurgaon',
  'Noida',
  'Kolkata',
  'Ahmedabad',
  'Chandigarh',
  'Jaipur',
];
export function discovery(people = false, city = '', max = '') {
  const params = new URLSearchParams();
  if (city) params.set('city', city);
  if (people) params.set('tab', 'roommates');
  if (max) params.set('max', max);
  return '/explore' + (params.size ? '?' + params : '');
}
