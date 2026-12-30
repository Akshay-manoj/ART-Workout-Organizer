import Link from "next/link";

export default function PrivacyPage() {
  const supportEmail = process.env.SUPPORT_EMAIL;

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-8 text-sm leading-relaxed text-[#cbd6d2]">
      <h1 className="text-2xl font-bold text-white">Privacy and workout data</h1>
      <p>Neon Auth manages the email address and credentials you use to sign in.</p>
      <p>
        The app stores training plans, workout history, gym expenses, settings, and any body measurements you
        enter on your device. When sync is available, those records are also stored in Neon
        and associated with your account so you can use them across devices.
      </p>
      <p>
        Export a JSON copy from History. To remove your account and synced data, open Cloud Sync
        in History and choose Delete Account. The app clears the current device when deletion
        succeeds. Clear site data separately on any other devices that still hold a local copy.
      </p>
      {supportEmail && (
        <p>For help with your data, email <a className="underline" href={`mailto:${supportEmail}`}>{supportEmail}</a>.</p>
      )}
      <Link className="inline-block underline" href="/">Back to workout organiser</Link>
    </main>
  );
}
