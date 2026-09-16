import { type AppType } from "next/app";
import { type Session } from "next-auth";
import { SessionProvider } from "next-auth/react";
import { api } from "../utils/api";
import "../styles/globals.css";
import { NextUIProvider } from "@nextui-org/react";
import Head from "next/head";

const MyApp: AppType<{ session: Session | null }> = ({
    Component,
    pageProps: { session, ...pageProps },
}) => {
    return (
        <>
            <Head>
                <title>PokerCat — Texas Hold&apos;em with friends</title>
                <meta
                    name="description"
                    content="Play Texas Hold'em Poker in your browser with friends."
                />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <meta name="theme-color" content="#0a1f17" />
                <link rel="icon" href="/favicon.ico" />
                {/* Default to dark ("casino") mode unless the user explicitly
                    chose light. Runs before paint to avoid a flash. */}
                <script
                    dangerouslySetInnerHTML={{
                        __html: `(function(){try{var m=localStorage.getItem('darkMode');if(m!=='false'){document.documentElement.classList.add('dark')}else{document.documentElement.classList.add('light')}}catch(e){document.documentElement.classList.add('dark')}})()`,
                    }}
                />
            </Head>
            <SessionProvider session={session}>
                <NextUIProvider>
                    <Component {...pageProps} />
                </NextUIProvider>
            </SessionProvider>
        </>
    );
};

export default api.withTRPC(MyApp);
