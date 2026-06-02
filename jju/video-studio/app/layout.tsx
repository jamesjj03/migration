import "./globals.css";

export const metadata = {
  title: "JJU Video Studio",
  description: "Local-first video generation and editing for JJ University marketing clips.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="studioOnlyBody">
        {children}
      </body>
    </html>
  );
}
