import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';

const FEATURES = [
  ['grid', 'Registration without clashes', 'Students build a timetable with no clash and register in one click.'],
  ['check', 'Attendance in seconds', 'Teachers mark the class that is on now. Students see their own percentage.'],
  ['course', 'Classes in one place', 'Notes, assignments, quizzes and marks for every course.'],
];

export default function Home() {
  return (
    <>
      <div className="wrap hero-c">
        <span className="hero-tag">For universities, schools and colleges</span>
        <h1>Run your campus <em>in one place.</em></h1>
        <p className="lead">Registration, classes, attendance and fees in one simple app.</p>
        <div className="hero-actions-pub">
          <Link className="btn" to="/apply">Apply for your institution</Link>
          <Link className="btn ghost" to="/login">Sign in</Link>
        </div>
        <div className="trust">
          <span><Icon name="check" size={16} />Free for students</span>
          <span><Icon name="check" size={16} />Pay online</span>
          <span><Icon name="check" size={16} />Phone and laptop</span>
        </div>
      </div>

      <section className="band"><div className="wrap">
        <h2 className="big">What your campus gets</h2>
        <div className="three">
          {FEATURES.map(([ic, h, p]) => (
            <div className="feat" key={h}><span className="fi"><Icon name={ic} size={22} /></span><h3>{h}</h3><p>{p}</p></div>
          ))}
        </div>
      </div></section>

      <section className="band"><div className="wrap">
        <h2 className="big">Ready in a day</h2>
        <p className="sub">No software to install on your side. We set everything up for you.</p>
        <div className="steps3">
          <div className="st"><h3>Apply</h3><p>Tell us about your institution and choose a plan.</p></div>
          <div className="st"><h3>We set you up</h3><p>We check your application and send your admin their sign-in details.</p></div>
          <div className="st"><h3>Add your people</h3><p>Import students and teachers from Excel, or share a class code so they join themselves.</p></div>
        </div>
      </div></section>

      <div className="wrap"><div className="free-band">
        <h2>Always free for students and teachers</h2>
        <p>Only the institution pays. Starter plans begin at ৳2,000 a month.</p>
        <Link className="btn" to="/pricing">See plans and pricing</Link>
      </div></div>
    </>
  );
}
