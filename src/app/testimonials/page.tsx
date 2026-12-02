import { redirect } from 'next/navigation';

/** Public testimonials live on the homepage section. */
export default function TestimonialsPage() {
  redirect('/#customer-testimonials');
}
