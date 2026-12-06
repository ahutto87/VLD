import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Globe,
  Calendar,
  Clock,
  Video,
  Users,
  Wallet,
  CheckCircle,
  ExternalLink,
  Lock,
  Sparkles,
  BookOpen,
  Package
} from 'lucide-react';
import SEOHead from './SEOHead';
import NewsletterSignup from './NewsletterSignup';
import {
  HYPNOBIRTHING_CLASS,
  getClassDetails,
  isClassRegistrationOpen,
  loadClassDraft,
  saveClassDraft,
  toClassLanguage
} from '../utils/hypnobirthingClass';
import {
  CARD_FEE_PERCENT,
  classRegistrationUrl,
  formatUsd,
  isCardPaymentEnabled,
  withCardFee,
  type CheckoutItem
} from '../utils/checkout';

type ClassPaymentItem = Extract<CheckoutItem, 'hypnobirthing_class_deposit' | 'hypnobirthing_class_full'>;

interface FormValues {
  fullName: string;
  email: string;
  phone: string;
  dueDate: string;
  partnerName: string;
  firstBaby: '' | 'yes' | 'no';
  birthPlace: '' | 'hospital' | 'birth_center' | 'home' | 'unsure';
  message: string;
  payment: ClassPaymentItem | '';
  acceptTerms: boolean;
  company: string; // honeypot — hidden from people, filled in by bots
}

const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const inputClass = (hasError: boolean) =>
  `w-full px-4 py-3 border rounded-xl bg-white/90 text-terracotta placeholder:text-terracotta/50 focus:outline-none focus:ring-2 focus:ring-coral-300 focus:border-transparent ${
    hasError ? 'border-red-400' : 'border-coral-200'
  }`;

interface FieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}

const Field: React.FC<FieldProps> = ({ id, label, required, hint, error, children }) => {
  const { t } = useTranslation();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-terracotta mb-1.5">
        {label}{' '}
        {required ? '*' : <span className="font-normal text-terracotta/70">{t('hb_class.form.optional')}</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-terracotta/70">{hint}</p>}
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
};

const HypnobirthingClassPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const language = toClassLanguage(i18n.language);
  const isSpanish = language === 'es';
  const details = getClassDetails(language);
  const isOpen = isClassRegistrationOpen();

  const [submitError, setSubmitError] = useState(false);
  // Stays true while the browser leaves for Stripe's page, so the button can't be pressed twice
  const [redirecting, setRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    // A parent who backs out of Stripe's page comes back to the answers they gave
    defaultValues: { firstBaby: '', birthPlace: '', payment: '', ...loadClassDraft<FormValues>(), company: '' }
  });
  const selectedPayment = watch('payment');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // The registration travels with the payment: the checkout server creates Stripe's payment
  // page, and only sends the registration emails once Stripe confirms the payment
  const onSubmit = async (values: FormValues) => {
    setSubmitError(false);
    try {
      const response = await fetch(classRegistrationUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...values,
          item: values.payment,
          lang: language,
          // Wording for the welcome email, in the parent's language
          emailSubject: t('hb_class.email.welcome_subject'),
          classDates: details.dates,
          classTime: details.time,
          firstClass: details.firstClass,
          fee: details.fee,
          deposit: details.deposit,
          balance: details.balance,
          materialsNote: details.materialsNote
        })
      });
      if (!response.ok) throw new Error(`Registration failed: ${response.status}`);
      const { url } = (await response.json()) as { url: string };
      saveClassDraft({ ...values, company: '' });
      setRedirecting(true);
      window.location.assign(url);
    } catch (error) {
      console.error('❌ Class registration failed:', error);
      setSubmitError(true);
    }
  };

  const detailItems = [
    { icon: Calendar, text: details.dates },
    { icon: Clock, text: details.time },
    { icon: Sparkles, text: t('hb_class.page.format') },
    { icon: Video, text: t('hb_class.page.online') },
    { icon: Users, text: t('hb_class.page.fee', { fee: details.fee }) },
    { icon: Wallet, text: t('hb_class.page.deposit', { deposit: details.deposit }) },
    ...(details.materialsNote ? [{ icon: Package, text: details.materialsNote }] : [])
  ];

  const steps = [
    t('hb_class.page.step_1', { deposit: details.deposit, fee: details.fee }),
    t('hb_class.page.step_2'),
    t('hb_class.page.step_3', { balance: details.balance })
  ];

  const paymentOptions: { item: ClassPaymentItem; title: string; hint: string; amount: number }[] = [
    {
      item: 'hypnobirthing_class_deposit',
      title: t('hb_class.form.payment_deposit', { deposit: details.deposit }),
      hint: t('hb_class.form.payment_deposit_hint', { balance: details.balance }),
      amount: HYPNOBIRTHING_CLASS.deposit
    },
    {
      item: 'hypnobirthing_class_full',
      title: t('hb_class.form.payment_full', { fee: details.fee }),
      hint: t('hb_class.form.payment_full_hint'),
      amount: HYPNOBIRTHING_CLASS.fee
    }
  ];

  const busy = isSubmitting || redirecting;

  const renderForm = () => (
    <div className="card">
      <h2 className="text-3xl font-bold text-terracotta mb-6">{t('hb_class.form.title')}</h2>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <Field id="hb-full-name" label={t('hb_class.form.full_name')} required error={errors.fullName?.message}>
          <input
            id="hb-full-name"
            type="text"
            autoComplete="name"
            maxLength={100}
            placeholder={t('hb_class.form.full_name_placeholder')}
            aria-invalid={!!errors.fullName}
            className={inputClass(!!errors.fullName)}
            {...register('fullName', {
              validate: (value) => !!value.trim() || t('hb_class.form.errors.required')
            })}
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Field id="hb-email" label={t('hb_class.form.email')} required error={errors.email?.message}>
            <input
              id="hb-email"
              type="email"
              autoComplete="email"
              placeholder={t('hb_class.form.email_placeholder')}
              aria-invalid={!!errors.email}
              className={inputClass(!!errors.email)}
              {...register('email', {
                required: t('hb_class.form.errors.required'),
                pattern: { value: /^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/, message: t('hb_class.form.errors.email') }
              })}
            />
          </Field>

          <Field id="hb-phone" label={t('hb_class.form.phone')} required error={errors.phone?.message}>
            <input
              id="hb-phone"
              type="tel"
              autoComplete="tel"
              placeholder={t('hb_class.form.phone_placeholder')}
              aria-invalid={!!errors.phone}
              className={inputClass(!!errors.phone)}
              {...register('phone', {
                required: t('hb_class.form.errors.required'),
                validate: (value) => value.replace(/\D/g, '').length >= 10 || t('hb_class.form.errors.phone')
              })}
            />
          </Field>
        </div>

        <Field id="hb-due-date" label={t('hb_class.form.due_date')} required error={errors.dueDate?.message}>
          <input
            id="hb-due-date"
            type="date"
            min={todayIso()}
            aria-invalid={!!errors.dueDate}
            className={inputClass(!!errors.dueDate)}
            {...register('dueDate', {
              required: t('hb_class.form.errors.required'),
              validate: (value) => value >= todayIso() || t('hb_class.form.errors.due_date')
            })}
          />
        </Field>

        <Field id="hb-partner-name" label={t('hb_class.form.partner_name')} hint={t('hb_class.form.partner_hint')}>
          <input
            id="hb-partner-name"
            type="text"
            maxLength={100}
            className={inputClass(false)}
            {...register('partnerName')}
          />
        </Field>

        <Field id="hb-first-baby" label={t('hb_class.form.first_baby')}>
          <select id="hb-first-baby" className={inputClass(false)} {...register('firstBaby')}>
            <option value="">{t('hb_class.form.select')}</option>
            <option value="yes">{t('hb_class.form.first_baby_yes')}</option>
            <option value="no">{t('hb_class.form.first_baby_no')}</option>
          </select>
        </Field>

        <Field id="hb-birth-place" label={t('hb_class.form.birth_place')}>
          <select id="hb-birth-place" className={inputClass(false)} {...register('birthPlace')}>
            <option value="">{t('hb_class.form.select')}</option>
            <option value="hospital">{t('hb_class.form.birth_place_hospital')}</option>
            <option value="birth_center">{t('hb_class.form.birth_place_birth_center')}</option>
            <option value="home">{t('hb_class.form.birth_place_home')}</option>
            <option value="unsure">{t('hb_class.form.birth_place_unsure')}</option>
          </select>
        </Field>

        <Field id="hb-message" label={t('hb_class.form.message')}>
          <textarea
            id="hb-message"
            rows={4}
            maxLength={500}
            placeholder={t('hb_class.form.message_placeholder')}
            className={`${inputClass(false)} resize-none`}
            {...register('message')}
          />
        </Field>

        {/* Honeypot: off-screen, skipped by keyboard and screen readers */}
        <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
          <label htmlFor="hb-company">Company</label>
          <input id="hb-company" type="text" tabIndex={-1} autoComplete="off" {...register('company')} />
        </div>

        <fieldset>
          <legend className="block text-sm font-semibold text-terracotta mb-1.5">
            {t('hb_class.form.payment_title')} *
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {paymentOptions.map(({ item, title, hint, amount }) => (
              <label
                key={item}
                className={`flex items-start gap-3 rounded-2xl border p-4 cursor-pointer transition-colors ${
                  selectedPayment === item ? 'border-coral-300 bg-cream-100' : 'border-coral-200 bg-white/80 hover:bg-cream-50'
                }`}
              >
                <input
                  type="radio"
                  value={item}
                  className="mt-1 w-4 h-4 accent-coral-300 cursor-pointer"
                  {...register('payment', { required: t('hb_class.form.errors.payment') })}
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-terracotta">{title}</span>
                  <span className="block text-sm font-semibold text-coral-300">
                    {t('hb_class.form.payment_total', { total: formatUsd(withCardFee(amount)) })}
                  </span>
                  <span className="block text-xs text-terracotta/70 mt-1">{hint}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.payment && <p className="mt-1 text-sm text-red-600">{errors.payment.message}</p>}
          <p className="mt-2 text-xs text-terracotta/70 leading-relaxed">
            {t('hb_class.form.payment_fee_note', { percent: CARD_FEE_PERCENT })}
          </p>
        </fieldset>

        <div>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 w-4 h-4 accent-coral-300 cursor-pointer"
              aria-invalid={!!errors.acceptTerms}
              {...register('acceptTerms', { required: t('hb_class.form.errors.consent') })}
            />
            <span className="text-sm text-terracotta/90 leading-relaxed">
              {t('hb_class.form.agree_prefix')}{' '}
              <Link to="/terms-of-service" target="_blank" className="underline underline-offset-2 hover:text-coral-200">
                {t('hb_class.form.terms_link')}
              </Link>{' '}
              {t('hb_class.form.and')}{' '}
              <Link to="/privacy-policy" target="_blank" className="underline underline-offset-2 hover:text-coral-200">
                {t('hb_class.form.privacy_link')}
              </Link>
              . *
            </span>
          </label>
          {errors.acceptTerms && <p className="mt-1 text-sm text-red-600">{errors.acceptTerms.message}</p>}
        </div>


        {submitError && (
          <p role="alert" className="text-sm text-red-600">{t('hb_class.form.errors.submit')}</p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full btn-primary flex items-center justify-center gap-2 text-lg py-4 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {busy ? (
            <>
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              <span>{t('hb_class.form.submitting')}</span>
            </>
          ) : (
            <>
              <Lock className="w-4 h-4" />
              <span>{t('hb_class.form.submit')}</span>
            </>
          )}
        </button>
      </form>
    </div>
  );

  // Without the checkout server (VITE_CHECKOUT_SERVER_URL), enrollment can't take the deposit
  const renderUnavailable = () => (
    <div className="card text-center space-y-3">
      <h2 className="text-3xl font-bold text-terracotta">{t('hb_class.unavailable.title')}</h2>
      <p className="text-terracotta">{t('hb_class.unavailable.message')}</p>
      <a
        href="mailto:violadoula@gmail.com"
        className="inline-block font-semibold text-terracotta underline underline-offset-2 hover:text-coral-200"
      >
        violadoula@gmail.com
      </a>
    </div>
  );

  const renderClosed = () => (
    <div className="card space-y-6">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-terracotta mb-3">{t('hb_class.closed.title')}</h2>
        <p className="text-terracotta">{t('hb_class.closed.message')}</p>
      </div>
      <NewsletterSignup variant="card" />
      <p className="text-center">
        <a
          href="mailto:violadoula@gmail.com"
          className="text-sm text-terracotta underline underline-offset-2 hover:text-coral-200"
        >
          {t('hb_class.closed.contact')}
        </a>
      </p>
    </div>
  );

  return (
    <>
      <SEOHead pageKey="hypnobirthing-class" />
      <div className="min-h-screen" style={{ backgroundColor: '#FAF3E3' }}>
        <header className="py-6 px-4" style={{ backgroundColor: '#FBEBD2' }}>
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
            <Link
              to="/"
              className="inline-flex items-center space-x-2 text-gray-700 hover:text-coral-300 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>{isSpanish ? 'Volver al Inicio' : 'Back to Home'}</span>
            </Link>
            <button
              type="button"
              onClick={() => i18n.changeLanguage(isSpanish ? 'en' : 'es')}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-full text-sm font-medium text-terracotta hover:bg-cream-50 transition-colors"
            >
              <Globe className="w-4 h-4" />
              <span lang={isSpanish ? 'en' : 'es'}>{t('hb_class.page.language_toggle')}</span>
            </button>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 py-12">
          <div className="text-center mb-10">
            <p className="text-sm font-semibold uppercase tracking-widest text-coral-300 mb-3">
              {t('hb_class.page.eyebrow', { cohort: details.cohort })}
            </p>
            <h1 className="text-4xl md:text-5xl font-bold text-terracotta mb-4">{t('hb_class.page.title')}</h1>
            <p className="text-lg text-terracotta/80 max-w-2xl mx-auto">{t('hb_class.page.subtitle')}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
            <div className="space-y-6">
              <div className="card">
                <h2 className="text-2xl font-bold text-terracotta mb-4">{t('hb_class.page.details_title')}</h2>
                <ul className="space-y-3">
                  {detailItems.map(({ icon: Icon, text }) => (
                    <li key={text} className="flex items-start gap-3">
                      <Icon className="w-5 h-5 text-coral-300 mt-0.5 flex-shrink-0" />
                      <span className="text-terracotta">{text}</span>
                    </li>
                  ))}
                </ul>

                <h3 className="text-lg font-bold text-terracotta mt-6 mb-3">{t('hb_class.page.includes_title')}</h3>
                <ul className="space-y-2">
                  {(t('hb_class.page.includes', { returnObjects: true }) as string[]).map((included) => (
                    <li key={included} className="flex items-start gap-3">
                      <BookOpen className="w-5 h-5 text-coral-300 mt-0.5 flex-shrink-0" />
                      <span className="text-terracotta">{included}</span>
                    </li>
                  ))}
                </ul>

                {isOpen && (
                  <p className="mt-6 text-sm font-semibold text-coral-300">{t('hb_class.page.limited')}</p>
                )}
              </div>

              {isOpen && (
                <div className="card">
                  <h2 className="text-2xl font-bold text-terracotta mb-4">{t('hb_class.page.steps_title')}</h2>
                  <ol className="space-y-4">
                    {steps.map((step, index) => (
                      <li key={index} className="flex items-start gap-3">
                        <span className="w-7 h-7 rounded-full bg-coral-300 text-white text-sm font-semibold flex items-center justify-center flex-shrink-0">
                          {index + 1}
                        </span>
                        <span className="text-terracotta leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            <div className="lg:row-span-2">
              {!isOpen ? renderClosed() : isCardPaymentEnabled ? renderForm() : renderUnavailable()}
            </div>

            <div className="card">
              <img
                src="/hypnobirthing-logo.png"
                alt="HypnoBirthing International — The Mongan Method"
                className="w-full max-w-xs mx-auto mb-6 logo-transparent"
              />
              <h2 className="text-2xl font-bold text-terracotta mb-4">{t('hypnobirthing.what_you_learn')}</h2>
              <ul className="space-y-2 mb-6">
                {(t('hypnobirthing.benefits', { returnObjects: true }) as string[]).map((benefit) => (
                  <li key={benefit} className="flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 text-coral-300 mt-1 flex-shrink-0" />
                    <span className="text-terracotta">{benefit}</span>
                  </li>
                ))}
              </ul>
              <a
                href="https://hypnobirthing.com/directory/hypnobirthing/the-woodlands/viomar-guerere/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-sm font-semibold text-terracotta underline underline-offset-2 hover:text-coral-200"
              >
                <ExternalLink className="w-4 h-4" />
                {t('hypnobirthing_form.directory_badge')}
              </a>
            </div>
          </div>
        </main>

        <footer className="py-6 px-4 text-center" style={{ backgroundColor: '#D17D44', color: '#FAF3E3' }}>
          <p className="text-sm">{t('footer.copyright')}</p>
        </footer>
      </div>
    </>
  );
};

export default HypnobirthingClassPage;
