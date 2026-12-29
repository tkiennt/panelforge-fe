import React from 'react';
import flyingPage from '@/roles/guest/landing/homepage/art/flight.webp';
import './lost-page-notice.css';

/** Khung truyện cho trang không mở được (địa chỉ sai, link xem thử hỏng): hình trang giấy bay và lối đi tiếp. */
export const LostPageNotice: React.FC<{
  title: string;
  description: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, description, children, className = '' }) => (
  <section
    className={`pf-lost-page grid w-full max-w-4xl border-3 border-studio-ink bg-studio-paper-pure text-studio-ink md:grid-cols-2 ${className}`}
  >
    <div className='grid place-items-center overflow-hidden border-b-3 border-studio-ink bg-(image:--comic-rays) p-6 md:border-r-3 md:border-b-0'>
      <img
        src={flyingPage}
        alt=''
        width={900}
        height={900}
        className='h-48 w-auto object-contain md:h-80'
      />
    </div>
    <div className='flex flex-col justify-center gap-4 p-6 md:p-10'>
      <h1 className='text-2xl font-extrabold text-balance md:text-3xl'>{title}</h1>
      <div className='space-y-2 text-base text-studio-ink-muted'>{description}</div>
      <div className='mt-2 flex flex-wrap items-center gap-3'>{children}</div>
    </div>
  </section>
);
